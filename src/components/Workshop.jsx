import { useState, useEffect, useRef, useCallback, useMemo, Fragment } from "react";
import { createWorker } from "tesseract.js";
import { api, SUPABASE_URL, SUPABASE_KEY, uploadToStorage, deleteFromStorage } from "../lib/api.js";
import { getSettings, C, curSym } from "../lib/settings.js";
import { quoteViewText, DEFAULT_QUOTE_VIEW, fmtAmt, fmtDT, fmtD, makeId, makeToken, today, toImgUrl, partPhotoUrls, waLink, REF_NEWCOMER_BONUS_DAYS, REF_REFERRER_REWARD_DAYS, normMake, openLabelWindow, openPartLabelsWindow, openShelfLabelWindow, parseComboItems, justBrakesUrl, justBrakesHasMakePage, SAFELINE_BRAKES_URL, nemigaVinUrl, isChineseVin, CHINACARMART_URL } from "../lib/helpers.js";
import { tSt } from "../lib/i18n.js";
import { CSS } from "../styles.js";
import { ErrorBoundary, LogoSVG, ShopLogo, Overlay, MHead, FL, FG, FD, DriveImg, StatusBadge, ImgPreview, ImgLightbox, CompareLightbox, AdBanner, RenewalDocsModal } from "../components/shared.jsx";
import { VehiclePhotoUploader, VehicleSearchBar } from "./RfqVehicles.jsx";
import { WsStockPage, WsStockModal, WsStockAdjustModal } from "./ws/Stock.jsx";
import { WsServicesPage, WsServiceModal } from "./ws/Services.jsx";
import { WsSuppliersPage, WsSupplierModal, CAR_BRANDS } from "./ws/WsSuppliers.jsx";
import { SupplierPriceBookPage } from "./ws/SupplierPriceBook.jsx";
import { WsTransferPage } from "./ws/Transfer.jsx";
import { WsDocumentsPage } from "./ws/Documents.jsx";
import { WsMechanicPayPage } from "./ws/MechanicPay.jsx";
import { WsCarSalesPage, CarSalesRow, carSalesList, loadBuyoutListings } from "./ws/CarSales.jsx";
import { printChecklistReport, printJobCardSheet, printWorkshopInvoice, printWorkshopQuote, CHECKLIST_ITEMS } from "./ws/Print.jsx";
import { BookInModal } from "./ws/BookIn.jsx";
import { WsCustomerMessageModal } from "./ws/CustomerMessage.jsx";
import { WsVoiceMessageModal } from "./ws/VoiceMessage.jsx";
import { WsScrapyardMatchPage } from "./ws/ScrapyardMatch.jsx";
import { WsCustomersPage, WsCustomerForm, WsVehicleForm, LicenceRenewalModal, WsLicenceRenewalsPage } from "./ws/Customers.jsx";
import { WsSupplierInvoicesPage, WsSupInvoiceModal, WsSupInvoiceViewModal, WsSupPaymentModal, WsSupReturnModal } from "./ws/SupplierInvoices.jsx";
import { poEtaInfo, ETA_COLOR, ETA_BG } from "../lib/poEta.js";
import { WsCreatePoFromJobModal, WsPurchaseOrdersPage, WsPurchaseOrderModal, WsReceiveGoodsModal } from "./ws/PurchaseOrders.jsx";
import { WsQuoteModal, WsInvoiceEditModal, WsPaymentModal, WsDepositModal, WsStatementModal, WorkshopInvoiceModal } from "./ws/InvoiceModals.jsx";
import { WorkshopFeedbackButton } from "./ws/Feedback.jsx";
import { HelpIcon } from "./HelpIcon.jsx";
import { WsServiceRemindersPage, JobReminderCard } from "./ws/ServiceReminders.jsx";
import { JobTimeProfitCard, WsPerformanceReport } from "./ws/TimeProfit.jsx";


// ═══════════════════════════════════════════════════════════════
// WORKSHOP CUSTOMERS PAGE
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// WORKSHOP PAGE
// ═══════════════════════════════════════════════════════════════
// Jobs/bookings often store the catalogue CODE (e.g. BM091D) in vehicle_model; show the real model name.
const resolveCarModel = (vehicles, make, model) => {
  if(!model) return model||"";
  const v = make ? (vehicles||[]).find(x=>(x.code===model||x.model===model)&&normMake(x.make)===normMake(make)) : null;
  return v ? v.model : model;
};

// ── Customer quotation sent / expiry helpers (use the existing status + valid_until fields) ──
const _ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const todayYmd = () => _ymd(new Date());
const addDaysYmd = (ymd, n) => { const [y,m,d]=String(ymd).slice(0,10).split("-").map(Number); return _ymd(new Date(y,m-1,d+n)); };
// Returns a badge descriptor when an open (not accepted/declined/converted) quotation is past
// or on its valid-until date, else null. Compared as local calendar dates, so it flips at midnight.
// Line icons for the job hub tiles (DESIGN.md: one consistent line-icon set instead of emoji)
const HUB_ICON_PATHS={
  car:<><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></>,
  camera:<><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></>,
  clipboard:<><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/></>,
  file:<><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></>,
  card:<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></>,
  send:<><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></>,
  store:<><path d="m2 7 1.5-4h17L22 7"/><path d="M2 7v1a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0V7"/><path d="M4 11v9h16v-9"/><path d="M9 20v-5h6v5"/></>,
};
function HubIcon({name,size=28}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{display:"block"}}>{HUB_ICON_PATHS[name]}</svg>;
}

// The customer booking link never expires. Its token is created ONCE: this reads the saved token from the
// database first and only makes a new one when the workshop truly has none. (Before, a click made while the
// profile was still loading, or an out-of-date cached profile, generated a fresh token and overwrote the
// saved one, which silently killed every booking link already sent out.)
async function ensureBookingToken(wsId) {
  const cur = await api.fresh("workshop_profiles", `id=eq.${encodeURIComponent(wsId)}&select=booking_token`);
  if (!Array.isArray(cur)) throw new Error(cur?.message || "Could not read the workshop profile");
  if (cur[0]?.booking_token) return cur[0].booking_token;
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const tok = Array.from({length: 8}, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  const res = await api.patch("workshop_profiles", "id", wsId, {booking_token: tok});
  if (Array.isArray(res) && res[0]?.booking_token) return res[0].booking_token;
  throw new Error(res?.message || "Save failed");
}

function quoteExpiry(q) {
  if (!q || !q.valid_until || ["accepted","declined","converted"].includes(q.status)) return null;
  const v = String(q.valid_until).slice(0,10), today = todayYmd();
  if (v < today) return {label:"⚠️ Expired",       color:"var(--red)", bg:"rgba(248,113,113,.15)"};
  if (v === today) return {label:"⏰ Expires today", color:"#f59e0b",    bg:"rgba(251,191,36,.18)"};
  return null;
}

// Has the job's parts list changed since this quotation was made? Compares the quotation's saved
// subtotal + ticked item ids against the live items (no snapshot column needed). Catches removed
// parts and any qty/price change on ticked ones; "notOn" counts job rows not on the quotation
// (could be deliberate, so it's only shown as a hint).
function quoteSync(q, items) {
  if (!q || ["converted","declined"].includes(q.status)) return null;
  let ids = null;
  try { ids = q.selected_item_ids ? JSON.parse(q.selected_item_ids).map(String) : null; } catch { ids = null; }
  const idSet = ids ? new Set(ids) : null;
  const live = items.filter(i => !idSet || idSet.has(String(i.id)));
  const removed = ids ? ids.filter(id => !items.some(i => String(i.id)===id)).length : 0;
  const nowSub = live.reduce((s,i)=>s+(+i.total||0),0);
  const subtotalChanged = q.subtotal!=null && Math.abs(nowSub-(+q.subtotal||0))>0.01;
  const notOn = idSet ? items.filter(i=>(i.description||"").trim() && !idSet.has(String(i.id))).length : 0;
  return {changed: removed>0 || subtotalChanged, removed, notOn, nowSub, quoteSub:+q.subtotal||0};
}

// Voice message toolbar button is hidden for now (feature kept intact) — set to true to bring it back.
const SHOW_VOICE_BUTTON = false;

export function WorkshopPage({jobs,jobsLoading=false,jobItems,invoices,quotes=[],parts=[],partFitments=[],vehicles=[],onRefreshVehicles,wsCustomers=[],wsVehicles=[],wsStock=[],wsServices=[],wsSuppliers=[],wsSupplierRequests=[],wsSupplierQuotes=[],wsSupplierInvoices=[],wsSupplierInvItems=[],wsSupplierPayments=[],wsSupplierReturns=[],wsDocs=[],settings,initialTab,ads=[],userCtx=null,onSaveJob,onDeleteJob,onMoveJob,onSaveItem,onDeleteItem,onSaveInvoice,onUpdateInvoice,onDeleteInvoice,onSaveQuote,onDeleteQuote,onConvertQuoteToInvoice,onSendQuoteForApproval,suppliers=[],onSaveWsCustomer,onDeleteWsCustomer,onSaveWsVehicle,onPatchWsVehicle,onDeleteWsVehicle,onSubmitBuyoutOffer,onConfirmBuyoutOffer,onSaveWsStock,onDeleteWsStock,onAdjustWsStock,onSaveWsService,onDeleteWsService,onSaveWsSupplier,onDeleteWsSupplier,onImportWsSuppliers,onApplySupplierPrice,onSaveWsSupplierRequest,onDeleteWsSupplierRequest,onSaveWsSupplierQuote,onSaveWsSupplierInvoice,onDeleteWsSupplierInvoice,onSaveWsSupplierPayment,onDeleteWsSupplierPayment,onSaveWsSupplierReturn,onSaveWsTransfer,onSaveWsDoc,onDeleteWsDoc,wsRole="main",wsId=null,wsProfiles=[],wsFriends=[],onAddWsFriend,onRemoveWsFriend,wsSqReplies=[],wsPurchaseOrders=[],wsPoItems=[],onGenerateWsQuoteLink,onSaveWsPurchaseOrder,onDeleteWsPurchaseOrder,onReceiveWsPurchaseOrder,wsLicenceRenewals=[],onSaveWsLicenceRenewal,onUpdateWsLicenceRenewal,wsBookings=[],onPatchWsBooking,onSaveWsBooking,onDeleteWsBooking,onRefreshBookings,onRefresh,onRefreshJobsBoard,onSubmitFeedback,wsProfile={},onSaveWsProfile,subActive=false,branches=[],onPlaceShopOrder,wsShopRequests=[],onSaveWsShopRequest,t,lang,wsLocked=false,wsDaysLeft=null,wsExpiresAt=null,wsSubStatus=null,onGoToSpareShopTab,onEditPart,onDeletePart,onAddPart,role=null,actingAsWsId="",onSwitchActingAsWorkshop,onDeleteWorkshopAccount,users=[],initialJobFilter=null,onConsumeInitialJobFilter,onReturnToVehicle,headerBookInTrigger=0,onFitmentsRemoved,onGoToScrapMatch,scrapMatchJobId=null,onScrapMatchConsumed,onOpenJobFromMatch,initialOpenJobId=null,onOpenJobConsumed}) {
  const [view,           setView]           = useState("list");
  const [activeJob,      setActiveJob]      = useState(null);
  const [editJob,        setEditJob]        = useState(null);
  const [filterSt,       setFilterSt]       = useState("__all__");
  const [search,         setSearch]         = useState("");
  // Seeded once from a "🔧 N job cards" click in Vehicle Management — a one-shot
  // navigation filter, not a persistent search. Consumed (cleared at the App level)
  // on mount so revisiting this tab later doesn't silently reapply a stale filter.
  const [jobIdFilter,    setJobIdFilter]    = useState(initialJobFilter);
  useEffect(()=>{ if(initialJobFilter) onConsumeInitialJobFilter?.(); },[]); // eslint-disable-line react-hooks/exhaustive-deps
  const jobIdFilterSet = useMemo(()=> jobIdFilter ? new Set(jobIdFilter.jobIds) : null, [jobIdFilter]);
  const [bookIn,         setBookIn]         = useState(false);
  // Fires from the "Book In Car" button relocated into the header strip (App.jsx velg-mainstrip)
  // on desktop widths — a counter (not a bool) so a repeat click while already open still registers.
  useEffect(()=>{ if(headerBookInTrigger) setBookIn(true); },[headerBookInTrigger]);
  const [wsTab,          setWsTab]          = useState(initialTab||"jobs");
  const [spareShopFilter, setSpareShopFilter] = useState({make:"", model:"", code:"", vin:"", engineNo:"", reg:"", jobId:"", jobLabel:"", jobCustomer:"", nonce:0});
  const [stmtCust,       setStmtCust]       = useState("");
  const [qInvModal,      setQInvModal]      = useState(null);
  const [sortBy,         setSortBy]         = useState("date_desc");
  const [pendingViewPoId,setPendingViewPoId] = useState(null);
  const [filterWs,      setFilterWs]      = useState("__all__");
  const [filterCity,    setFilterCity]    = useState("__all__");
  const [filterCountry, setFilterCountry] = useState("__all__");
  const [jobPage,   setJobPage]   = useState(0);
  const [bookingToken,    setBookingToken]    = useState(wsProfile?.booking_token||"");
  const [bookingsRefreshing, setBookingsRefreshing] = useState(false);
  const [bookingsLastAt,     setBookingsLastAt]     = useState(null);
  const [bkDeleteModal,   setBkDeleteModal]   = useState(null); // {booking}
  const [bkDeleteReason,  setBkDeleteReason]  = useState("");
  const [bkDeleteBy,      setBkDeleteBy]      = useState("");
  const [bkDeleting,      setBkDeleting]      = useState(false);
  const [bkShowDeleted,   setBkShowDeleted]   = useState(false);
  const [bkDeletedPeriod, setBkDeletedPeriod] = useState("week");
  const [bkAvailOpen,     setBkAvailOpen]     = useState(false);
  const [msgCtx,           setMsgCtx]          = useState(null); // customer-message draft window ({name,phone,reg,…,defaultTpl})
  const [voiceOpen,        setVoiceOpen]       = useState(false); // voice → message draft window
  const [bkWorkDays,      setBkWorkDays]      = useState([1,2,3,4,5]);
  const [bkHolidays,      setBkHolidays]      = useState([]);
  const [bkClosedDates,   setBkClosedDates]   = useState([]);
  const [bkView,          setBkView]          = useState("list"); // list|month|week
  const [bkSelDate,       setBkSelDate]       = useState(()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");});
  const [bkViewMonth,     setBkViewMonth]     = useState(()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),1);});
  const [bkViewWeekStart, setBkViewWeekStart] = useState(()=>{const d=new Date();const dow=(d.getDay()+6)%7;d.setDate(d.getDate()-dow);return d;});
  const [bkPaperBaseline, setBkPaperBaseline] = useState("");
  const [bkAvailSaving,   setBkAvailSaving]   = useState(false);
  const [bkNewHolDate,    setBkNewHolDate]    = useState("");
  const [bkNewHolName,    setBkNewHolName]    = useState("");
  const [bkNewClDate,     setBkNewClDate]     = useState("");
  const [bkNewClReason,   setBkNewClReason]   = useState("");
  const [bkCancelModal,   setBkCancelModal]   = useState(null);
  const [bkCancelReason,  setBkCancelReason]  = useState("");
  const [kanbanView,      setKanbanView]      = useState(true);

  // Spare Shop "quoted, awaiting your decision" count — polled here at the page level
  // (not just inside WsSpareShopTab) so the 🔔 shows up on the nav tab itself even
  // while the workshop user is sitting on Jobs/Bookings/etc, instead of only being
  // visible after they happen to click into Spare Shop.
  const [spareShopQuotedCount,setSpareShopQuotedCount]=useState(0);
  useEffect(()=>{
    if(!wsId||!wsProfile?.linked_branch_id) return;
    let cancelled=false;
    const poll=()=>{
      api.get("branch_stock_requests",`workshop_id=eq.${wsId}&status=eq.quoted&select=id`).then(rows=>{
        if(!cancelled&&Array.isArray(rows)) setSpareShopQuotedCount(rows.length);
      }).catch(()=>{});
    };
    poll();
    const timer=setInterval(poll,30000);
    return()=>{cancelled=true;clearInterval(timer);};
  },[wsId,wsProfile?.linked_branch_id]);
  // Check-in inspection completion, per active job — used to show an unmissable
  // "inspection pending" badge on kanban cards and a banner on the job detail page,
  // since inspections were getting skipped with nothing surfacing that fact anywhere
  // outside the Inspect tab itself. Scoped to non-Done/non-cancelled jobs only (a
  // finished job's inspection state isn't actionable anymore), and polled the same
  // way spareShopQuotedCount is above so it stays current across devices too.
  const activeJobIdsKey = jobs.filter(j=>j.status!=="Done"&&!j.is_cancelled).map(j=>j.id).join(",");
  const [jobChecklists, setJobChecklists] = useState([]);
  useEffect(()=>{
    if(!activeJobIdsKey){ setJobChecklists([]); return; }
    let cancelled=false;
    const poll=()=>{
      api.get("workshop_job_checklist",`job_id=in.(${activeJobIdsKey})&select=job_id,item_key,status`).then(rows=>{
        if(!cancelled&&Array.isArray(rows)) setJobChecklists(rows);
      }).catch(()=>{});
    };
    poll();
    const timer=setInterval(poll,60000);
    return()=>{cancelled=true;clearInterval(timer);};
  },[activeJobIdsKey]);
  // Optimistic local patch so the badge/banner update instantly in this session
  // instead of waiting for the next 60s poll.
  const onChecklistSaved=(jobId,key,status)=>{
    setJobChecklists(prev=>{
      const idx=prev.findIndex(r=>r.job_id===jobId&&r.item_key===key);
      if(idx>=0){ const next=[...prev]; next[idx]={...next[idx],status}; return next; }
      return [...prev,{job_id:jobId,item_key:key,status}];
    });
  };
  const checklistPendingFor=(jobId)=>{
    const doneKeys=new Set(jobChecklists.filter(c=>c.job_id===jobId&&c.status&&c.status!=="pending").map(c=>c.item_key));
    return CHECKLIST_ITEMS.length-doneKeys.size;
  };
  const [kanbanZoom,      setKanbanZoom]      = useState(()=>{try{return Number(localStorage.getItem("ws_kanban_zoom")||1);}catch{return 1;}});
  const KANBAN_WIDTHS=[150,200,270,340,420];
  const kanbanColW=KANBAN_WIDTHS[Math.max(0,Math.min(4,kanbanZoom))];
  // Admin dropdown shows jobs created per workshop. Counted from the DB (not `jobs`), because while
  // acting as one workshop `jobs` only holds that workshop's rows.
  const [wsJobCounts,setWsJobCounts]=useState({});
  useEffect(()=>{
    if(role!=="admin") return;
    api.get("workshop_jobs","select=workshop_id").then(rows=>{
      if(!Array.isArray(rows)) return;
      const c={}; rows.forEach(r=>{ const k=String(r.workshop_id); c[k]=(c[k]||0)+1; });
      setWsJobCounts(c);
    }).catch(()=>{});
  },[role,jobs.length]);
  const wsOptionLabel=p=>{
    const uname=users.find(u=>String(u.id)===String(p.id))?.username;
    const n=wsJobCounts[String(p.id)];
    return `${p.name||p.id}${uname?` (@${uname})`:""}${n!==undefined?` · ${n} jobs`:""}`;
  };
  const [deleteWsOpen,   setDeleteWsOpen]   = useState(false);
  const [deleteWsTyped,  setDeleteWsTyped]  = useState("");
  const [deleteWsBusy,   setDeleteWsBusy]   = useState(false);
  const [collapsedCols,   setCollapsedCols]   = useState(()=>{try{return new Set(JSON.parse(localStorage.getItem("ws_kanban_collapsed")||"[]"));}catch{return new Set();}});
  const [showKanbanPhotos,setShowKanbanPhotos]= useState(()=>{try{return localStorage.getItem("ws_kanban_photos")!=="0";}catch{return true;}});
  // Ads can be hidden while working; kept for this login only (sessionStorage, cleared on logout) so they are back next login.
  const [adsHidden,setAdsHidden]=useState(()=>{try{return sessionStorage.getItem("ws_ads_hidden")==="1";}catch{return false;}});
  const toggleAds=v=>{setAdsHidden(v);try{if(v)sessionStorage.setItem("ws_ads_hidden","1");else sessionStorage.removeItem("ws_ads_hidden");}catch{}};
  const [searchOpen,setSearchOpen]=useState(false); // phone: "Search job card" popup
  const [waitSel,setWaitSel]=useState(()=>new Set()); // ids ticked in that popup
  const [waitDeleting,setWaitDeleting]=useState(false);
  const [openInqOnJob,setOpenInqOnJob]=useState(false); // job opened from the waiting-inquiries popup → show its supplier inquiries straight away
  useEffect(()=>{ if(!activeJob) setOpenInqOnJob(false); },[activeJob]);
  const [waitInqOpen,setWaitInqOpen]=useState(false); // popup: supplier inquiries with no reply yet
  const [dateOpen,setDateOpen]=useState(false); const [dateDraft,setDateDraft]=useState({from:"",to:""}); // "Select date" popup
  const [kanbanFrom,setKanbanFrom]=useState(""); const [kanbanTo,setKanbanTo]=useState(""); // date_in range filter for the board
  const [hideFinished,setHideFinished]= useState(()=>{try{return localStorage.getItem("ws_kanban_hidefinished")==="1";}catch{return false;}});
  const [kanbanSearch,    setKanbanSearch]    = useState("");
  const [buyoutRows, setBuyoutRows] = useState([]); // this workshop's "sell car" listings, for the board's car-sale columns
  useEffect(()=>{ if(wsRole==="mechanic"||wsTab!=="jobs") return; let live=true; loadBuyoutListings().then(r=>{ if(live) setBuyoutRows(r); }).catch(()=>{}); return ()=>{ live=false; }; },[wsTab,wsRole]);
  const [kanbanNoteEdit,  setKanbanNoteEdit]  = useState(null);
  const [kanbanDueEdit,   setKanbanDueEdit]   = useState(null);
  const [kanbanAssignEdit,setKanbanAssignEdit]= useState(null);
  const [kanbanBkDateEdit,setKanbanBkDateEdit]= useState(null);
  const [expandedActions, setExpandedActions] = useState(null);
  const [jobDetailTab,    setJobDetailTab]    = useState("menu");
  const [kanbanInvJob,    setKanbanInvJob]    = useState(null);
  const [kanbanInvOpen,   setKanbanInvOpen]   = useState(false);
  const kanbanInvPanelRef = useRef(null);
  const [kanbanPayJob,    setKanbanPayJob]    = useState(null);
  const [dragOverColId,   setDragOverColId]   = useState(null);
  // Kanban columns used to mount every single job as a full JobCard regardless of
  // how many there were — fine for a new account, but a mature workshop (hundreds
  // of jobs across columns) was mounting 300+ complex card components at once on
  // every login. overflow:auto only clips them visually; React still builds and
  // holds all of them in memory. Cap what's rendered per column, "Load more" reveals
  // the rest — this was the leading suspect for the tablet running out of memory
  // and having its tab killed by Android right after logging into a large account.
  const KANBAN_PAGE_SIZE = 25;
  const [colVisibleCount, setColVisibleCount] = useState({});
  const dragJobRef = useRef(null);
  const kanbanScrollRef = useRef(null);
  const kDrag = useRef({on:false, x:0, sl:0, moved:false});
  const [jobsRefreshing,  setJobsRefreshing]  = useState(false);
  const [manualBk,        setManualBk]        = useState(null);  // manual booking form draft, null = closed
  const [manualBkSaving,  setManualBkSaving]  = useState(false);

  // Auto-refresh the Jobs kanban board so edits made on other devices (job details, quote/
  // invoice items, payments) show up without a manual refresh. Only polls while the board
  // itself is visible — never while a job is open, so an in-progress edit is never disturbed.
  useEffect(()=>{
    if(!onRefreshJobsBoard||wsTab!=="jobs"||view!=="list") return;
    const id=setInterval(()=>{ if(!document.hidden) onRefreshJobsBoard(); },30000);
    return ()=>clearInterval(id);
  },[wsTab,view,onRefreshJobsBoard]);

  // Arriving from Scrapyard Match's "Back to job card": open that job's card straight away.
  useEffect(()=>{
    if(!initialOpenJobId||!jobs.length) return;
    const j=jobs.find(x=>String(x.id)===String(initialOpenJobId));
    if(j){ setActiveJob(j); setView("job"); }
    onOpenJobConsumed&&onOpenJobConsumed();
  },[initialOpenJobId,jobs]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep activeJob in sync when jobs array refreshes
  useEffect(()=>{
    if(activeJob){
      const fresh=jobs.find(j=>j.id===activeJob.id);
      if(fresh) setActiveJob(fresh);
    }
  },[jobs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-refresh bookings every 30 s while on the bookings tab
  useEffect(()=>{
    if(wsTab!=="wsbookings"||!onRefreshBookings) return;
    const run=async()=>{ setBookingsRefreshing(true); await onRefreshBookings(); setBookingsRefreshing(false); setBookingsLastAt(new Date()); };
    const id=setInterval(run,30000);
    return()=>clearInterval(id);
  },[wsTab,onRefreshBookings]);

  useEffect(()=>{
    setBkWorkDays(wsProfile?.working_days||[1,2,3,4,5]);
    setBkHolidays(wsProfile?.public_holidays||[]);
    setBkClosedDates(wsProfile?.closed_dates||[]);
    setBkPaperBaseline(wsProfile?.paper_baseline_hours||"");
  },[wsProfile]);

  // Migration-drift self-check: if the time-tracking columns weren't added to
  // this Supabase instance yet, the dashboard would silently show empty
  // states forever with no error. Warn once per session instead.
  useEffect(()=>{
    if(!jobs?.length) return;
    if(!("closed_at" in jobs[0])){
      console.warn("[workshop time-tracking] workshop_jobs.closed_at column not found — has the schema migration been run on this Supabase instance?");
    }
  },[jobs]);

  const JOB_PAGE_SIZE = typeof window!=="undefined"&&window.innerWidth<=767 ? 5 : 20;

  const ST_COLOR = {"Pending":"var(--blue)","Checkup":"#38bdf8","In Progress":"var(--yellow)","Quoting":"var(--purple)","Ordered":"#818cf8","Done":"var(--green)","Delivered":"var(--text3)"};
  const ST_BG    = {"Pending":"rgba(96,165,250,.12)","Checkup":"rgba(56,189,248,.12)","In Progress":"rgba(251,191,36,.12)","Quoting":"rgba(167,139,250,.12)","Ordered":"rgba(129,140,248,.12)","Done":"rgba(52,211,153,.12)","Delivered":"rgba(100,116,139,.12)"};

  const kanbanSt = (job) => {
    if (job.is_problem)                          return {label:"⚠️ Problem Job",       color:"#f87171", bg:"rgba(248,113,113,.15)"};
    if (job.is_cancelled)                        return {label:"🚫 Cancelled",         color:"#ef4444", bg:"rgba(239,68,68,.15)"};
    const inv = jobInvoice(job.id);
    if (inv?.status==="paid")                    return {label:"💚 Payment Received",   color:"#10b981", bg:"rgba(16,185,129,.15)"};
    if (inv)                                     return {label:"🧾 Invoiced",           color:"#ff7a2e", bg:"rgba(255,122,46,.15)"};
    if (job.status==="Pending")                  return {label:"⏳ Pending",            color:"#a78bfa", bg:"rgba(167,139,250,.15)"};
    if (job.status==="In Progress")              return {label:"⚙️ In Progress",        color:"#fbbf24", bg:"rgba(251,191,36,.15)"};
    if (job.status==="Done")                     return {label:"✅ Done",               color:"#34d399", bg:"rgba(52,211,153,.15)"};
    if (job.status==="Delivered")                return {label:"🚗 Delivered",          color:"#94a3b8", bg:"rgba(148,163,184,.15)"};
    return                                              {label:job.status,              color:"var(--text3)", bg:"var(--surface2)"};
  };

  const wsProfileMap  = Object.fromEntries(wsProfiles.map(p=>[p.id, p.name||p.id]));
  const wsProfileMap2 = Object.fromEntries(wsProfiles.map(p=>[p.id, p]));
  const wsCities      = [...new Set(wsProfiles.map(p=>p.city).filter(Boolean))].sort();
  const wsCountries   = [...new Set(wsProfiles.map(p=>p.country).filter(Boolean))].sort();

  const filtered = jobs.filter(j=>{
    if(jobIdFilterSet&&!jobIdFilterSet.has(j.id)) return false;
    if(filterSt!=="__all__"&&j.status!==filterSt) return false;
    if(filterWs!=="__all__"&&j.workshop_id!==filterWs) return false;
    if(filterCity!=="__all__"){const p=wsProfileMap2[j.workshop_id];if(!p||p.city!==filterCity) return false;}
    if(filterCountry!=="__all__"){const p=wsProfileMap2[j.workshop_id];if(!p||p.country!==filterCountry) return false;}
    if(!search.trim()) return true;
    const s=search.toLowerCase();
    const wsName=wsProfileMap[j.workshop_id]||j.workshop_id||"";
    return `${j.customer_name} ${j.vehicle_reg} ${j.vehicle_make} ${j.vehicle_model} ${j.id} ${wsName}`.toLowerCase().includes(s);
  }).sort((a,b)=>{
    if(sortBy==="date_asc")  return (a.date_in||"").localeCompare(b.date_in||"");
    if(sortBy==="date_desc") return (b.date_in||"").localeCompare(a.date_in||"");
    if(sortBy==="customer")  return (a.customer_name||"").localeCompare(b.customer_name||"");
    if(sortBy==="job_id")    return a.id.localeCompare(b.id);
    if(sortBy==="make")      return `${a.vehicle_make||""} ${a.vehicle_model||""}`.localeCompare(`${b.vehicle_make||""} ${b.vehicle_model||""}`);
    return 0;
  });

  useEffect(()=>{ setJobPage(0); },[filterSt,search,sortBy,filterWs,filterCity,filterCountry,jobIdFilterSet]);

  const jobInvoice = (jobId) => invoices.find(i=>i.job_id===jobId);
  const jobQuote   = (jobId) => quotes.find(q=>q.job_id===jobId);
  const jobQuotes  = (jobId) => quotes.filter(q=>q.job_id===jobId);

  const C   = curSym(settings.currency||getSettings().currency);
  const fmt = v=>`${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;

  // Change the customer's requested date after the job's already been created —
  // the date only ever lives on the original workshop_bookings row (jobs don't
  // store their own copy), so this patches that row and the job card/detail
  // pick it up automatically via booking_id.
  const rescheduleBooking = async(bk, newDate) => {
    if(!onPatchWsBooking) return;
    await onPatchWsBooking(bk.id,{preferred_date:newDate||null});
  };

  const confirmBooking = async(b) => {
    let vehicleId = b.workshop_vehicle_id || null;
    if (!vehicleId) {
      const custId = makeId("WSC");
      await api.insert("workshop_customers",{id:custId,workshop_id:wsId,name:b.customer_name||"",phone:b.customer_phone||"",email:b.customer_email||null,created_at:new Date().toISOString()}).catch(()=>{});
      vehicleId = makeId("WSV");
      await api.insert("workshop_vehicles",{id:vehicleId,workshop_id:wsId,workshop_customer_id:custId,reg:b.vehicle_reg||"",make:b.vehicle_make||"",model:b.vehicle_model||"",year:b.vehicle_year||"",color:b.vehicle_color||"",vin:b.vin||"",engine_no:b.engine_no||"",licence_disc_expiry:b.licence_disc_expiry||""}).catch(()=>{});
    }
    const str = v => v?.toString().trim()||null;
    const int = v => v ? parseInt(v,10)||null : null;
    const newJob = {
      id:makeId("WSJ"), workshop_id:wsId, booking_id:b.id,
      customer_name:str(b.customer_name), customer_phone:str(b.customer_phone),
      workshop_vehicle_id:vehicleId,
      vehicle_reg:str(b.vehicle_reg), vehicle_make:str(b.vehicle_make), vehicle_model:str(b.vehicle_model),
      vehicle_year:int(b.vehicle_year), vehicle_color:str(b.vehicle_color),
      vin:str(b.vin), engine_no:str(b.engine_no),
      complaint:str(b.complaint), mileage:null,
      status:"Pending", date_in:today(),
      diagnosis:null, mechanic:null, notes:null, date_out:null,
    };
    // Use api.insert directly — onSaveJob does a PATCH when id is present, which is a no-op for a new row
    const res = await api.insert("workshop_jobs", newJob).catch(e=>({message:e.message}));
    if(!Array.isArray(res)){
      alert("❌ Failed to create job: "+(res?.message||"Unknown error — check Supabase logs"));
      return;
    }
    // Copy booking photos to job photos tab
    const photoUrls=[b.photo_1,b.photo_2,b.photo_3].filter(Boolean);
    for(const url of photoUrls){
      await api.insert("workshop_job_photos",{id:makeId("PH"),job_id:newJob.id,url,folder_path:"Booking_Photos"}).catch(()=>{});
    }
    // Copy booking photos to vehicle photo slots so they show on the kanban card
    const vehPhotoPatch={};
    if(b.photo_1) vehPhotoPatch.photo_front=b.photo_1;
    if(b.photo_2) vehPhotoPatch.photo_side=b.photo_2;
    if(b.photo_3) vehPhotoPatch.photo_rear=b.photo_3;
    if(Object.keys(vehPhotoPatch).length) await api.patch("workshop_vehicles","id",vehicleId,vehPhotoPatch).catch(()=>{});
    await onPatchWsBooking(b.id,{status:"job_created",workshop_vehicle_id:vehicleId});
    await onRefresh(); // sync DB → jobs list includes the new job
    setJobDetailTab("menu");
    setActiveJob(newJob);
    setWsTab("jobs");  // take the user to the jobs tab
    setView("job");
  };

  const bkWaLink = (booking, type, reason="", overrideDate="") => {
    const phone = booking.customer_phone||"";
    if(!phone) return "#";
    const shop = wsProfile?.name||"Workshop";
    const n = (booking.customer_name||"").split(" ")[0]||"there";
    const reg = booking.vehicle_reg||"";
    const dt = overrideDate||booking.preferred_date||"";
    const dtStr = dt ? ` on ${dt}` : "";
    let msg = "";
    if(type==="received") msg=`Hi ${n}, we received your booking request for ${reg}${dtStr}. We will contact you shortly to confirm. — ${shop}`;
    if(type==="confirm")  msg=`Hi ${n}, your booking for ${reg}${dtStr} is CONFIRMED! We look forward to seeing you. — ${shop}`;
    if(type==="cancel")   msg=`Hi ${n}, unfortunately we need to cancel your booking for ${reg}${dtStr}.${reason?` Reason: ${reason}`:""} Please contact us to reschedule. — ${shop}`;
    if(type==="closure")  msg=`Hi ${n}, we regret to inform you that we will be closed on ${dt||"that date"}${reason?` (${reason})`:""}. Your booking for ${reg} will need to be rescheduled. Please contact us. — ${shop}`;
    if(type==="reschedule") msg=`Hi ${n}, your booking for ${reg} has been moved${dtStr?` to${dtStr}`:""}. Please let us know if this works for you. — ${shop}`;
    if(type==="contact")  msg=`Hi ${n}, regarding your ${reg} booking${dtStr} — `;
    return waLink(phone, msg);
  };

  const saveAvailability = async () => {
    const baselineNum = bkPaperBaseline===""?null:+bkPaperBaseline;
    if(baselineNum!==null&&(!Number.isFinite(baselineNum)||baselineNum<1)){
      alert("Average Hours on Paper must be a number greater than 0");
      return;
    }
    setBkAvailSaving(true);
    const res = await api.patch("workshop_profiles","id",wsId,{
      working_days: bkWorkDays,
      public_holidays: bkHolidays,
      closed_dates: bkClosedDates,
      paper_baseline_hours: baselineNum,
    }).catch(e=>({message:e.message}));
    if(res&&!Array.isArray(res)&&res.message){
      alert("❌ Save failed: "+res.message+"\n\nYou need to run this SQL in Supabase first:\n\nALTER TABLE workshop_profiles\n  ADD COLUMN IF NOT EXISTS working_days jsonb DEFAULT '[1,2,3,4,5]'::jsonb,\n  ADD COLUMN IF NOT EXISTS public_holidays jsonb DEFAULT '[]'::jsonb,\n  ADD COLUMN IF NOT EXISTS closed_dates jsonb DEFAULT '[]'::jsonb,\n  ADD COLUMN IF NOT EXISTS paper_baseline_hours numeric CHECK (paper_baseline_hours > 0);");
    }
    setBkAvailSaving(false);
  };

  const flagProblem = async(job) => {
    await onSaveJob({...job, is_problem:true, problem_prev_status:job.status});
  };
  const unflagProblem = async(job) => {
    await onSaveJob({...job, is_problem:false, status:job.problem_prev_status||"Pending"});
  };
  const cancelJob = async(job) => {
    await onSaveJob({...job, is_cancelled:true, cancelled_prev_status:job.status});
  };
  const uncancelJob = async(job) => {
    await onSaveJob({...job, is_cancelled:false, status:job.cancelled_prev_status||"Pending"});
  };
  const moveJobStatus = async(job, newStatus) => {
    await onSaveJob({...job, status:newStatus});
  };

  // ── Job detail view ──────────────────────────────────────────
  if(view==="job"&&activeJob){
    const items = jobItems.filter(i=>i.job_id===activeJob.id);
    const inv   = jobInvoice(activeJob.id);
    const quotesForJob = jobQuotes(activeJob.id);
    return (
      <>
      <WorkshopJobDetail
        key={activeJob.id}
        job={activeJob} items={items} invoice={inv} quotes={quotesForJob}
        jobs={jobs} onChecklistSaved={onChecklistSaved} onGoToScrapMatch={onGoToScrapMatch}
        parts={parts} partFitments={partFitments} vehicles={vehicles} onRefreshVehicles={onRefreshVehicles} settings={settings}
        wsVehicles={wsVehicles} wsCustomers={wsCustomers} wsStock={wsStock} wsServices={wsServices}
        suppliers={suppliers} wsSuppliers={wsSuppliers} wsSupplierRequests={wsSupplierRequests}
        wsSupplierQuotes={wsSupplierQuotes}
        wsPurchaseOrders={wsPurchaseOrders.filter(p=>p.job_id===activeJob.id)}
        onSaveWsSupplierRequest={onSaveWsSupplierRequest}
        onDeleteWsSupplierRequest={onDeleteWsSupplierRequest}
        onSaveWsSupplierQuote={onSaveWsSupplierQuote}
        onSaveWsStock={onSaveWsStock}
        onSaveWsService={onSaveWsService}
        onDeleteWsService={onDeleteWsService}
        onSaveWsSupplier={onSaveWsSupplier}
        onApplySupplierPrice={onApplySupplierPrice}
        onBack={()=>{ setView("list"); setActiveJob(null); setWsTab("jobs"); }}
        onSaveJob={async(d,onProgress)=>{ await onSaveJob(d,onProgress); setActiveJob({...activeJob,...d}); }}
        onDeleteJob={async()=>{ await onDeleteJob(activeJob.id); setView("list"); setActiveJob(null); }}
        onMoveJob={async(targetWsId)=>{ await onMoveJob(activeJob.id,targetWsId); setView("list"); setActiveJob(null); }}
        onSaveItem={onSaveItem} onDeleteItem={onDeleteItem}
        onSaveInvoice={onSaveInvoice} onUpdateInvoice={onUpdateInvoice} onDeleteInvoice={onDeleteInvoice}
        onSaveQuote={onSaveQuote} onDeleteQuote={onDeleteQuote} onConvertQuoteToInvoice={onConvertQuoteToInvoice}
        onSendQuoteForApproval={onSendQuoteForApproval}
        onSaveWsVehicle={onSaveWsVehicle}
        onPatchWsVehicle={onPatchWsVehicle}
        onSubmitBuyoutOffer={onSubmitBuyoutOffer}
        onConfirmBuyoutOffer={onConfirmBuyoutOffer}
        wsRole={wsRole}
        sqReplies={wsSqReplies.filter(r=>wsSupplierRequests.some(req=>req.id===r.request_id&&req.job_id===activeJob.id))}
        onGenerateWsQuoteLink={onGenerateWsQuoteLink}
        onSaveWsPurchaseOrder={onSaveWsPurchaseOrder}
        onViewPurchaseOrders={()=>{ setView("list"); setWsTab("wssuporders"); }}
        onViewPO={(poId)=>{ setPendingViewPoId(poId); setView("list"); setWsTab("wssuporders"); }}
        onGoToStock={()=>{ setView("list"); setWsTab("wsstock"); }}
        onGoToSpareShop={(make,model,code,vin,engineNo,reg,jobId,jobLabel,jobCustomer)=>{ setSpareShopFilter(p=>({make:make||"",model:model||"",code:code||"",vin:vin||"",engineNo:engineNo||"",reg:reg||"",jobId:jobId||"",jobLabel:jobLabel||"",jobCustomer:jobCustomer||"",nonce:p.nonce+1})); setView("list"); setWsTab("spareshop"); }}
        onSaveWsLicenceRenewal={onSaveWsLicenceRenewal}
        wsLicenceRenewals={wsLicenceRenewals}
        onUpdateWsLicenceRenewal={onUpdateWsLicenceRenewal}
        onSaveWsBooking={onSaveWsBooking}
        wsId={wsId}
        wsProfile={wsProfile}
        onSaveWsProfile={onSaveWsProfile}
        wsProfiles={wsProfiles}
        wsFriends={wsFriends}
        onAddWsFriend={onAddWsFriend}
        onRemoveWsFriend={onRemoveWsFriend}
        mainBranchId={branches.find(b=>b.is_main)?.id||null}
        branches={branches}
        wsShopRequests={wsShopRequests.filter(r=>r.job_id===activeJob.id)}
        onSaveWsShopRequest={onSaveWsShopRequest}
        sourceBooking={wsBookings.find(bk=>bk.id===activeJob.booking_id)||null}
        onPatchWsBooking={onPatchWsBooking}
        initialTab={jobDetailTab}
        openSupplierSend={openInqOnJob}
        onRefresh={onRefresh}
        wsLocked={wsLocked}
        userCtx={userCtx}
        onOpenJob={(j)=>{setJobDetailTab("menu");setActiveJob(j);setView("job");}}
        t={t} lang={lang}/>
      <WorkshopFeedbackButton page={`Job Detail — ${activeJob.vehicle_reg||activeJob.id}`} userCtx={userCtx} onSubmit={onSubmitFeedback}/>
      </>
    );
  }

  // ── Sub-nav tabs ─────────────────────────────────────────────
  const quoteResponses = quotes.filter(q=>q.confirm_status==="confirmed"||q.confirm_status==="declined").length;
  const WS_TABS = wsRole==="mechanic" ? [
    ["jobs",       "🔧 Jobs",        jobs.length],
  ] : [
    ["jobs",       "🔧 Jobs",        jobs.length],
    ["customers",  "👥 Customers",   wsCustomers.length],
    ["wsbookings", wsBookings.filter(b=>b.status==="pending").length>0?`🗓️ Bookings 🔔`:"🗓️ Bookings", wsBookings.filter(b=>b.status!=="deleted").length||null],
    ["wsreminders", "🔔 Reminders", null],
    ["quotations", quoteResponses>0?`📝 Quotations 🔔`:"📝 Quotations",  quotes.length],
    ["invoices",   "🧾 Invoices",    invoices.length],
    ["payments",   "💳 Payments",    invoices.filter(i=>(+i.paid_amount||0)>0).length],
    ["wsstock",      "📦 WS Stock",    wsStock.length],
    ["wsservices",   "🔧 Services",    wsServices.length],
    ["wssuppliers",  "🏪 Suppliers",   wsSuppliers.length],
    ["wssuporders",  "📋 Purchase Orders", wsPurchaseOrders.length],
    ["wspricebook",  "💲 Supplier Price Book", null],
    ["wssupinv",    "🧾 Supplier Inv",wsSupplierInvoices.length],
    ["wstransfer",   "🔄 Transfer",    null],
    ...(wsProfile?.linked_branch_id?[["spareshop",spareShopQuotedCount>0?`🏪 Spare Shop 🔔`:"🏪 Spare Shop",spareShopQuotedCount||null]]:[]),
    ["wsmechpay",  "💼 Mechanic Pay", null],
    ["wscarforsale",  "🏷️ For Sale Cars", null],
    ["wscarsold",     "🏁 Sold Cars", null],
    ["wscarcancelled","❌ Cancelled Sales", null],
    ["wsdocs",     "📎 Documents",   wsDocs.length],
    ["wsmatch",    "🔎 Scrapyard Match"],
    ["wslicencerenewal", "🪪 Licence Renewals", wsLicenceRenewals.length||null],
    ["statement",  "📋 Statement",   null],
    ["report",     "📊 Report",      null],
  ];

  // ── Report stats ─────────────────────────────────────────────
  const totalInvoiced  = invoices.reduce((s,i)=>s+(+i.total||0),0);
  const totalPaid      = invoices.reduce((s,i)=>s+(+i.paid_amount||0),0);
  const totalOutstanding = totalInvoiced - totalPaid;

  return (
    <div className="fu">
      {searchOpen&&(
        <Overlay onClose={()=>setSearchOpen(false)}>
          <MHead title="🔍 Search job card" sub="Plate, customer, car, complaint, mechanic…" onClose={()=>setSearchOpen(false)}/>
          <input className="inp" autoFocus value={kanbanSearch} onChange={e=>setKanbanSearch(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter")setSearchOpen(false);}} placeholder="Type to search…" style={{width:"100%",fontSize:16,padding:"12px 14px",marginBottom:14}}/>
          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{setKanbanSearch("");setSearchOpen(false);}}>Clear</button>
            <button className="btn btn-primary" style={{flex:2}} onClick={()=>setSearchOpen(false)}>Search</button>
          </div>
        </Overlay>
      )}
      {waitInqOpen&&(()=>{
        const answered=new Set([...wsSqReplies.map(r=>r.request_id),...wsSupplierQuotes.map(q=>q.request_id)]);
        const pend=wsSupplierRequests.filter(r=>!answered.has(r.id)&&jobs.some(j=>j.id===r.job_id&&!j.is_cancelled))
          .sort((a,b)=>new Date(a.sent_at||a.created_at||0)-new Date(b.sent_at||b.created_at||0));
        return (
          <Overlay onClose={()=>{setWaitInqOpen(false);setWaitSel(new Set());}}>
            <MHead title="⏳ Inquiries waiting for a reply" sub={`${pend.length} supplier inquir${pend.length===1?"y":"ies"} · longest wait first`} onClose={()=>{setWaitInqOpen(false);setWaitSel(new Set());}}/>
            {pend.length>0&&(
              <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginBottom:10}}>
                <button type="button" className="btn btn-ghost btn-xs" onClick={()=>setWaitSel(new Set(pend.map(r=>r.id)))}>☑ Select all</button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={()=>setWaitSel(new Set())}>☐ Unselect all</button>
                {onDeleteWsSupplierRequest&&!wsLocked&&<button type="button" className="btn btn-xs" disabled={!waitSel.size||waitDeleting}
                  style={{marginLeft:"auto",color:"#fff",background:waitSel.size?"var(--red)":"var(--surface3)",border:"none",opacity:waitSel.size?1:.6}}
                  onClick={async()=>{
                    const ids=pend.filter(r=>waitSel.has(r.id)).map(r=>r.id);
                    if(!ids.length||!window.confirm(`Delete ${ids.length} selected inquir${ids.length===1?"y":"ies"}? This cannot be undone.`)) return;
                    setWaitDeleting(true);
                    for(const id of ids){ try{ await onDeleteWsSupplierRequest(id); }catch{} }
                    setWaitSel(new Set()); setWaitDeleting(false);
                  }}>{waitDeleting?"Deleting…":`🗑 Delete selected (${waitSel.size})`}</button>}
              </div>
            )}
            {pend.length===0&&<div style={{padding:20,textAlign:"center",color:"var(--text3)"}}>🎉 Every inquiry has been answered.</div>}
            <div style={{display:"flex",flexDirection:"column",gap:8,maxHeight:"60vh",overflowY:"auto"}}>
              {pend.map(r=>{
                const job=jobs.find(j=>j.id===r.job_id);
                const h=Math.floor((Date.now()-new Date(r.sent_at||r.created_at||Date.now()).getTime())/36e5);
                const w=h>=48?`${Math.floor(h/24)} days`:`${h} h`;
                const late=h>=4;
                let parts=[]; try{parts=JSON.parse(r.parts_list||"[]");}catch{}
                const wa=r.supplier_phone?waLink(r.supplier_phone,`Hi ${r.supplier_name||""}, a gentle reminder about the parts quote I sent you ${w} ago for ${job?.vehicle_reg||"our job"}. Could you please reply with your prices today?${r.token?`
${window.location.origin}?ws_supreq=${r.token}`:""}
Thank you!`):null;
                return (
                  <div key={r.id} style={{background:"var(--surface)",border:`1px solid ${late?"rgba(239,68,68,.35)":"var(--border)"}`,borderRadius:12,padding:"10px 12px",fontSize:12}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <input type="checkbox" checked={waitSel.has(r.id)} aria-label="Select this inquiry" style={{width:18,height:18,flexShrink:0,accentColor:"var(--accent)"}}
                        onChange={e=>setWaitSel(prev=>{const n=new Set(prev); if(e.target.checked) n.add(r.id); else n.delete(r.id); return n;})}/>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontWeight:700,fontSize:14,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>📲 {r.supplier_name||r.supplier_phone||"Unknown supplier"}</div>
                        <div style={{fontSize:11,color:"var(--text3)"}}>🚗 {job?.vehicle_reg||"—"}{job?.customer_name?` · ${job.customer_name}`:""}</div>
                      </div>
                      <span style={{fontSize:11,fontWeight:700,flexShrink:0,borderRadius:99,padding:"3px 10px",color:late?"var(--red)":"var(--text3)",background:late?"rgba(239,68,68,.12)":"var(--surface3)"}}>⏳ {w}</span>
                    </div>
                    <div style={{fontSize:11,color:"var(--text2)",margin:"6px 0 8px",lineHeight:1.4}}>📋 {parts.slice(0,4).join(", ")||"—"}{parts.length>4?` +${parts.length-4} more`:""}</div>
                    <div style={{display:"flex",gap:6}}>
                      {wa&&<a href={wa} target="_blank" rel="noreferrer" style={{flex:1,textAlign:"center",fontSize:11,fontWeight:700,color:"#25D366",background:"rgba(37,211,102,.1)",border:"1px solid rgba(37,211,102,.4)",borderRadius:8,padding:"6px 8px",textDecoration:"none"}}>🔔 Remind</a>}
                      {job&&<button type="button" onClick={()=>{setWaitInqOpen(false);setWaitSel(new Set());setOpenInqOnJob(true);setJobDetailTab("menu");setActiveJob(job);setView("job");}} style={{flex:1,fontSize:11,fontWeight:700,color:"var(--text2)",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"6px 8px",cursor:"pointer"}}>📋 Open inquiry</button>}
                      {onDeleteWsSupplierRequest&&!wsLocked&&<button type="button" title="Delete this inquiry" disabled={waitDeleting}
                        onClick={async()=>{ if(!window.confirm("Delete this inquiry?")) return; setWaitDeleting(true); try{ await onDeleteWsSupplierRequest(r.id); }catch{} setWaitSel(prev=>{const n=new Set(prev); n.delete(r.id); return n;}); setWaitDeleting(false); }}
                        style={{flexShrink:0,fontSize:12,color:"var(--red)",background:"rgba(239,68,68,.08)",border:"1px solid rgba(239,68,68,.3)",borderRadius:8,padding:"6px 10px",cursor:"pointer"}}>🗑</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </Overlay>
        );
      })()}
      {dateOpen&&(
        <Overlay onClose={()=>setDateOpen(false)}>
          <MHead title="📅 Select date" sub="Show jobs booked in between" onClose={()=>setDateOpen(false)}/>
          <div style={{display:"flex",flexDirection:"column",gap:12,marginBottom:16}}>
            <div><div style={{fontSize:12,fontWeight:700,color:"var(--text3)",marginBottom:4}}>START DATE</div>
              <input className="inp" type="date" value={dateDraft.from} max={dateDraft.to||undefined} onChange={e=>setDateDraft(d=>({...d,from:e.target.value}))}/></div>
            <div><div style={{fontSize:12,fontWeight:700,color:"var(--text3)",marginBottom:4}}>END DATE</div>
              <input className="inp" type="date" value={dateDraft.to} min={dateDraft.from||undefined} onChange={e=>setDateDraft(d=>({...d,to:e.target.value}))}/></div>
          </div>
          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{setKanbanFrom("");setKanbanTo("");setDateOpen(false);}}>Clear</button>
            <button className="btn btn-primary" style={{flex:2}} onClick={()=>{setKanbanFrom(dateDraft.from);setKanbanTo(dateDraft.to);setDateOpen(false);}}>Apply</button>
          </div>
        </Overlay>
      )}
      {wsTab!=="jobs"&&<WorkshopFeedbackButton page={WS_TABS.find(([v])=>v===wsTab)?.[1]?.replace(/^\S+\s/,"")||wsTab} userCtx={userCtx} onSubmit={onSubmitFeedback}/>}
      {wsLocked&&(
        <div style={{marginBottom:8,padding:"6px 12px",background:"rgba(239,68,68,.1)",border:"1px solid rgba(239,68,68,.4)",borderRadius:8,display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:14,flexShrink:0}}>🔒</span>
          <div style={{flex:1,fontSize:12,fontWeight:700,color:"var(--red)"}}>Expired{wsDaysLeft!==null?` · ${Math.abs(wsDaysLeft)}d overdue`:""}</div>
          <div style={{fontSize:11,color:"var(--text3)",whiteSpace:"nowrap"}}>Book In &amp; Photos still work</div>
        </div>
      )}
      {/* Subscription banner + jobs/invoices summary now show inside the global
          header row next to "VelGenius | Workshop" (App.jsx velg-mainstrip-wsinfo)
          — this used to be its own separate row here, directly below that header,
          reading as a second, disconnected header. Kept the loading spinner below
          since the merged version can't react to jobsLoading. */}
      {/* ── Page header ── */}
      <div className="ws-head" style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14,flexWrap:"wrap",gap:10}}>
        <div>
          {jobsLoading&&jobs.length===0&&(
            <p style={{color:"var(--accent)",fontWeight:600,fontSize:13,marginTop:2}}>
              <span style={{display:"inline-block",animation:"spin 1s linear infinite"}}>⟳</span> Loading jobs…
            </p>
          )}
        </div>
        <div className="ws-head-side" style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:8}}>
          {wsDaysLeft!==null&&!wsExpiresAt&&!wsLocked&&(()=>{
            const col=wsDaysLeft<=3?"#ef4444":wsDaysLeft<=7?"#ff7a2e":"#22c55e";
            const label=wsDaysLeft<=0?"⚠️ Today":`✅ ${wsDaysLeft}d left`;
            return <span className={wsDaysLeft<=7?"wsFlash":undefined} style={{background:col+"22",border:`1px solid ${col}66`,borderRadius:99,padding:"3px 12px",fontSize:12,color:col,fontWeight:700,whiteSpace:"nowrap"}}>{label}</span>;
          })()}
          {role==="admin"&&wsProfiles.length>0&&(
            <div style={{display:"flex",alignItems:"center",gap:6}}>
              {actingAsWsId&&<span style={{fontSize:11,fontWeight:700,color:"var(--accent)",whiteSpace:"nowrap"}}>🔁 Acting as</span>}
              <select className="inp" value={actingAsWsId||"__all__"}
                onChange={e=>onSwitchActingAsWorkshop&&onSwitchActingAsWorkshop(e.target.value==="__all__"?"":e.target.value)}
                title="Switch into a specific workshop's account to view/edit as them — no separate login needed"
                style={{flex:"0 0 auto",width:"auto",minWidth:170,fontSize:12,padding:"6px 10px",
                  borderColor:actingAsWsId?"var(--accent)":undefined,
                  background:actingAsWsId?"rgba(255,122,46,.08)":undefined,
                  fontWeight:actingAsWsId?700:400}}>
                <option value="__all__">🏪 All Workshops (aggregate view)</option>
                {wsProfiles.map(p=>(
                  <option key={p.id} value={p.id}>{wsOptionLabel(p)}</option>
                ))}
              </select>
              {actingAsWsId&&(
                <button className="btn btn-ghost btn-sm" style={{color:"var(--red)"}}
                  onClick={()=>onSwitchActingAsWorkshop&&onSwitchActingAsWorkshop("")}>✕ Exit</button>
              )}
              {actingAsWsId&&onDeleteWorkshopAccount&&(
                <button className="btn btn-ghost btn-sm" style={{color:"var(--red)",borderColor:"rgba(248,113,113,.4)"}}
                  title="Permanently delete this workshop account and all its data"
                  onClick={()=>{setDeleteWsTyped("");setDeleteWsOpen(true);}}>🗑 Delete Workshop</button>
              )}
            </div>
          )}
        </div>
      </div>

      {wsTab==="jobs"&&(
          <div className="ws-toolbar" style={{display:"flex",gap:8,alignItems:"center",marginBottom:14,flexWrap:"wrap"}}>
            {!wsId&&wsProfiles.length>0&&(
              <select className="inp" value={filterWs} onChange={e=>{setFilterWs(e.target.value);setFilterCity("__all__");setFilterCountry("__all__");}} style={{flex:"0 0 auto",width:"auto",minWidth:160}}>
                <option value="__all__">🏪 All Workshops</option>
                {wsProfiles.map(p=>(
                  <option key={p.id} value={p.id}>{wsOptionLabel(p)}</option>
                ))}
              </select>
            )}
            <button className="btn btn-primary hide-desktop ws-bookin" style={{fontSize:14,padding:"9px 18px"}} onClick={()=>setBookIn(true)}>📷 {t?.bookInCar||"Book In Car"}</button>
            {wsProfile?.linked_branch_id&&onGoToSpareShopTab&&(
              <button className="btn btn-ghost hide-desktop ws-spare" style={{fontSize:14,padding:"9px 14px",border:"1px solid rgba(96,165,250,.4)",color:"var(--blue)"}} onClick={()=>onGoToSpareShopTab()}>🔍 {t?.searchSpare||"Search Spare"}</button>
            )}
            <WsShareButtons t={t} wsId={wsId} wsRole={wsRole} wsProfile={wsProfile} onTokenSaved={setBookingToken} className="hide-desktop" compact/>
            <HelpIcon topic="book-in-car" className="hide-desktop"/>
            {/* Moved right after Book In Car — on mobile this used to sit after the
                Search box, which greedily takes remaining row width and pushed this
                toggle onto its own near-empty row by itself. Anchoring it here means
                it wraps together with Book In Car instead of looking stranded. */}
            <div style={{display:"flex",gap:2,marginLeft:4,border:"1px solid var(--border)",borderRadius:8,overflow:"hidden"}}>
              <button title="List view" style={{padding:"7px 11px",border:"none",cursor:"pointer",background:!kanbanView?"var(--accent)":"transparent",color:!kanbanView?"#fff":"var(--text3)",fontSize:14,lineHeight:1}} onClick={()=>setKanbanView(false)}>≡</button>
              <button title="Board view" style={{padding:"7px 11px",border:"none",cursor:"pointer",background:kanbanView?"var(--accent)":"transparent",color:kanbanView?"#fff":"var(--text3)",fontSize:14,lineHeight:1}} onClick={()=>setKanbanView(true)}>⬜</button>
            </div>
            {kanbanView&&(
              <div className="ws-search" style={{position:"relative",marginLeft:4,flex:1,minWidth:160,maxWidth:420}}>
                <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",fontSize:14,color:"var(--text3)",pointerEvents:"none"}}>🔍</span>
                <input value={kanbanSearch} onChange={e=>setKanbanSearch(e.target.value)}
                  placeholder={t?.wsSearchBoard||"Search board…"} className="ws-search-inp" style={{width:"100%",padding:"9px 30px 9px 32px",border:"1px solid var(--border)",borderRadius:8,background:"var(--surface2)",color:"var(--text1)",fontSize:14,outline:"none",boxSizing:"border-box"}}/>
                {kanbanSearch&&<button onClick={()=>setKanbanSearch("")} style={{position:"absolute",right:6,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:13,lineHeight:1}}>✕</button>}
              </div>
            )}
            <div className="show-mobile ws-tabsel-wrap">
              <select className="inp ws-tabsel" value={wsTab} onChange={e=>{ const v=e.target.value; setWsTab(v); if(v==="spareshop") setSpareShopFilter({make:"",model:""}); }} style={{fontWeight:600,fontSize:13,padding:"8px 8px",height:40}}>
          {WS_TABS.map(([v,label,cnt])=>(
            <option key={v} value={v}>{label}{cnt!=null?` (${cnt})`:""}</option>
          ))}
        </select>
            </div>
            {kanbanView&&(
              <button className="btn btn-ghost hide-desktop ws-searchbtn" onClick={()=>setSearchOpen(true)}
                style={{justifyContent:"flex-start",gap:8,fontSize:14,fontWeight:600,borderColor:kanbanSearch?"var(--accent)":undefined,background:kanbanSearch?"rgba(255,122,46,.12)":undefined}}>
                <span>🔍</span><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{kanbanSearch||"Search job card"}</span>
                {kanbanSearch&&<span role="button" aria-label="Clear search" onClick={e=>{e.stopPropagation();setKanbanSearch("");}} style={{marginLeft:"auto",color:"var(--red)",fontWeight:800}}>✕</span>}
              </button>
            )}
            <button className="btn btn-ghost ws-refresh" title={t?.wsRefreshJobs||"Refresh jobs"} disabled={jobsRefreshing}
              onClick={async()=>{if(!onRefresh)return;setJobsRefreshing(true);try{await onRefresh();}finally{setJobsRefreshing(false);}}}
              style={{opacity:jobsRefreshing?.6:1}}>
              <span style={{display:"inline-block",animation:jobsRefreshing?"spin 0.8s linear infinite":"none",fontSize:15,lineHeight:1}}>🔄</span>
            </button>
            {SHOW_VOICE_BUTTON&&<button className="btn btn-ghost" title="Voice message — say who to notify and what" aria-label="Voice message" onClick={()=>setVoiceOpen(true)}
              style={{fontSize:15,lineHeight:1}}>🎤</button>}
            {kanbanView&&(
              <div className="hide-mobile" style={{display:"contents"}}>
                <div style={{display:"flex",gap:2,marginLeft:4,border:"1px solid var(--border)",borderRadius:8,overflow:"hidden"}}>
                  <button title={t?.wsZoomOut||"Zoom out"} disabled={kanbanZoom<=0}
                    style={{padding:"7px 11px",border:"none",cursor:kanbanZoom<=0?"not-allowed":"pointer",background:"transparent",color:kanbanZoom<=0?"var(--text3)":"var(--text1)",fontSize:14,lineHeight:1,opacity:kanbanZoom<=0?.4:1}}
                    onClick={()=>{const z=Math.max(0,kanbanZoom-1);setKanbanZoom(z);try{localStorage.setItem("ws_kanban_zoom",z);}catch{}}}>−</button>
                  <div style={{padding:"7px 8px",fontSize:11,fontWeight:700,color:"var(--text1)",display:"flex",alignItems:"center",gap:4,borderLeft:"1px solid var(--border)",borderRight:"1px solid var(--border)"}}>
                    {["XS","S","M","L","XL"][kanbanZoom]}
                    <span style={{color:"var(--text3)",fontWeight:400}}>{kanbanColW}px</span>
                  </div>
                  <button title={t?.wsZoomIn||"Zoom in"} disabled={kanbanZoom>=4}
                    style={{padding:"7px 11px",border:"none",cursor:kanbanZoom>=4?"not-allowed":"pointer",background:"transparent",color:kanbanZoom>=4?"var(--text3)":"var(--text1)",fontSize:14,lineHeight:1,opacity:kanbanZoom>=4?.4:1}}
                    onClick={()=>{const z=Math.min(4,kanbanZoom+1);setKanbanZoom(z);try{localStorage.setItem("ws_kanban_zoom",z);}catch{}}}>＋</button>
                </div>
                <button title={showKanbanPhotos?(t?.wsHidePhotosTip||"Hide car photos"):(t?.wsShowPhotosTip||"Show car photos")}
                  style={{display:"flex",alignItems:"center",gap:5,padding:"7px 10px",border:"1px solid var(--border)",borderRadius:8,background:showKanbanPhotos?"var(--surface2)":"transparent",cursor:"pointer",fontSize:12,fontWeight:600,color:"var(--text2)",lineHeight:1,marginLeft:4,whiteSpace:"nowrap"}}
                  onClick={()=>{const v=!showKanbanPhotos;setShowKanbanPhotos(v);try{localStorage.setItem("ws_kanban_photos",v?"1":"0");}catch{}}}>
                  <span style={{fontSize:14}}>{showKanbanPhotos?"🚗":"🚫"}</span>
                  <span className="hide-mobile">{t?.wsPhotos||"Photos"}</span>
                </button>
                <button title={hideFinished?(t?.wsShowFinishedTip||"Show Payment Received & Cancelled columns"):(t?.wsHideFinishedTip||"Collapse Payment Received & Cancelled columns — focus on active work")}
                  style={{display:"flex",alignItems:"center",gap:5,padding:"7px 10px",border:"1px solid var(--border)",borderRadius:8,background:hideFinished?"var(--surface2)":"transparent",cursor:"pointer",fontSize:12,fontWeight:600,color:"var(--text2)",lineHeight:1,marginLeft:4,whiteSpace:"nowrap"}}
                  onClick={()=>{const v=!hideFinished;setHideFinished(v);try{localStorage.setItem("ws_kanban_hidefinished",v?"1":"0");}catch{}}}>
                  <span style={{fontSize:14}}>{hideFinished?"🙈":"✅"}</span>
                  <span className="hide-mobile">{hideFinished?(t?.wsFinishedHidden||"Finished Hidden"):(t?.wsHideFinished||"Hide Finished")}</span>
                </button>
              </div>
            )}
            {kanbanView&&(
              <button className="ws-datebtn" onClick={()=>{ const iso=d=>d.toLocaleDateString("en-CA"); const now=new Date(); const wk=new Date(now); wk.setDate(wk.getDate()-7); setDateDraft({from:kanbanFrom||iso(wk),to:kanbanTo||iso(now)}); setDateOpen(true); }}
                title="Show only jobs booked in between two dates"
                style={{display:"flex",alignItems:"center",gap:6,padding:"8px 12px",marginLeft:4,border:`1px solid ${kanbanFrom||kanbanTo?"var(--accent)":"var(--border)"}`,borderRadius:8,background:kanbanFrom||kanbanTo?"rgba(255,122,46,.12)":"transparent",cursor:"pointer",fontSize:13,fontWeight:700,color:"var(--text2)",whiteSpace:"nowrap"}}>
                <span>📅</span>
                <span>{kanbanFrom||kanbanTo?`${kanbanFrom||"…"} → ${kanbanTo||"…"}`:"Select date"}</span>
                {kanbanFrom&&kanbanTo&&(()=>{ const n=Math.max(1,Math.round((new Date(kanbanTo)-new Date(kanbanFrom))/864e5)); return <span style={{fontSize:11,fontWeight:800,color:"var(--accent)",background:"rgba(255,122,46,.15)",borderRadius:99,padding:"1px 8px"}}>{n} day{n===1?"":"s"}</span>; })()}
                {(kanbanFrom||kanbanTo)&&<span role="button" aria-label="Clear dates" title="Clear dates" onClick={e=>{e.stopPropagation();setKanbanFrom("");setKanbanTo("");}} style={{color:"var(--red)",fontWeight:800,paddingLeft:2}}>✕</span>}
              </button>
            )}
            {kanbanView&&wsRole!=="mechanic"&&(()=>{ const answered=new Set([...wsSqReplies.map(r=>r.request_id),...wsSupplierQuotes.map(q=>q.request_id)]); const n=wsSupplierRequests.filter(r=>!answered.has(r.id)&&jobs.some(j=>j.id===r.job_id&&!j.is_cancelled)).length; return n>0&&(
              <button onClick={()=>setWaitInqOpen(true)} title="Supplier inquiries still waiting for a reply"
                style={{display:"flex",alignItems:"center",gap:6,padding:"8px 12px",marginLeft:4,border:"1px solid rgba(239,68,68,.4)",borderRadius:8,background:"rgba(239,68,68,.08)",cursor:"pointer",fontSize:13,fontWeight:700,color:"var(--red)",whiteSpace:"nowrap"}}>
                ⏳ <span>{n} waiting</span>
              </button>); })()}
            <WorkshopFeedbackButton headless page="Jobs" userCtx={userCtx} onSubmit={onSubmitFeedback}/>
          </div>
      )}

      {/* ── Sub-navigation (desktop) — REMOVED. Every WS_TABS destination now has its
           own sidebar item (see WS_TAB_IDS / grp_workshop / grp_ws_jobs in App.jsx),
           so this horizontal pill row was pure duplication — customer feedback was
           that it (and the ad banner above it) ate too much space and most of the
           tabs went unused. wsTab is still driven by App.jsx's `tab` (via
           WorkshopPage's initialTab prop + key remount), and by the handful of
           in-page buttons that call setWsTab() directly (e.g. the Kanban "Jobs →"
           shortcut) — this block only removed the always-visible pill duplicate. ── */}
      {/* ── Sub-navigation (mobile dropdown) — kept: the sidebar is hidden below
           768px in favour of the bottom mobile-nav bar, so this remains the only
           way to reach these sub-sections on an actual phone. ── */}
      {wsTab!=="jobs"&&(
      <div className="show-mobile ws-subnav-m" style={{marginBottom:8}}>
        <select className="inp" value={wsTab} onChange={e=>{ const v=e.target.value; setWsTab(v); if(v==="spareshop") setSpareShopFilter({make:"",model:""}); }} style={{width:"100%",fontWeight:600,padding:"6px 10px",fontSize:13}}>
          {WS_TABS.map(([v,label,cnt])=>(
            <option key={v} value={v}>{label}{cnt!=null?` (${cnt})`:""}</option>
          ))}
        </select>
      </div>
      )}

      {wsTab!=="spareshop"&&!(wsProfile?.hide_ads&&subActive)&&(
        <div className="ws-compact-header">
          <svg className="ws-compact-header-icon" viewBox="0 0 120 120" fill="none">
            <path d="M44,15 L60,34 L76,15 L107,33 L107,87 L60,114 L13,87 L13,33 Z" fill="var(--surface2)" stroke="var(--text3)" strokeWidth="7"/>
            <path d="M22,74 H36 L42,62 L49,86 L55,74 H58 L64,64 L74,52 H88 L96,62 L101,65 V74" fill="none" stroke="#e85d04" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
            <circle cx="70" cy="77" r="7" fill="var(--surface2)" stroke="#e85d04" strokeWidth="6"/>
            <circle cx="93" cy="77" r="7" fill="var(--surface2)" stroke="#e85d04" strokeWidth="6"/>
          </svg>
          <div className="ws-compact-header-word"><span className="velg-vel">VEL</span>GENIUS</div>
          {adsHidden
            ? <button onClick={()=>toggleAds(false)} style={{marginLeft:"auto",padding:"5px 12px",border:"1px solid var(--border)",borderRadius:99,background:"var(--surface2)",color:"var(--text3)",fontSize:11,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>📢 Show ads</button>
            : <div style={{position:"relative",flex:1,minWidth:0}}>
                <AdBanner ads={ads} page="workshop" userCtx={userCtx} homeLoc={wsProfile} height={140} mobileHeight={112} tabletHeight={90}/>
                <button onClick={()=>toggleAds(true)} title="Hide ads while you work (they come back next login)"
                  style={{position:"absolute",top:6,left:6,zIndex:5,padding:"3px 10px",border:"none",borderRadius:99,background:"rgba(0,0,0,.6)",color:"#fff",fontSize:11,fontWeight:700,cursor:"pointer"}}>✕ Hide ads</button>
              </div>}
        </div>
      )}

      {/* ── Resume Job banner (navigated away via Go to Stock / View POs) ── */}
      {activeJob&&view==="list"&&(
        <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",marginBottom:14,background:"rgba(255,122,46,.1)",border:"1px solid rgba(255,122,46,.35)",borderRadius:10}}>
          <span style={{fontSize:22,flexShrink:0}}>📋</span>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontWeight:700,fontSize:13,marginBottom:1}}>Job in progress</div>
            <div style={{fontSize:12,color:"var(--text2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
              <code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)"}}>{activeJob.id}</code>
              {" · "}<strong>{activeJob.vehicle_reg||"—"}</strong>
              {" · "}{activeJob.customer_name||""}
              {activeJob.complaint&&<span style={{color:"var(--text3)"}}>{" · "}⚠️ {activeJob.complaint.slice(0,50)}{activeJob.complaint.length>50?"…":""}</span>}
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={()=>setView("job")}>← Back to Job</button>
          <button className="btn btn-ghost btn-sm" onClick={()=>setActiveJob(null)} title="Dismiss">✕</button>
        </div>
      )}

      {/* ══════════════ JOBS TAB ══════════════ */}
      {wsTab==="jobs"&&(<>
        {jobIdFilter&&(
          <div style={{display:"flex",alignItems:"center",gap:10,padding:"9px 14px",marginBottom:14,background:"rgba(167,139,250,.1)",border:"1px solid rgba(167,139,250,.35)",borderRadius:10}}>
            <span style={{fontSize:16,flexShrink:0}}>🔧</span>
            <div style={{flex:1,fontSize:13}}>
              Showing only job cards matched to <strong>{jobIdFilter.label}</strong> — {jobIdFilterSet.size} job{jobIdFilterSet.size!==1?"s":""}
            </div>
            {onReturnToVehicle&&jobIdFilter.returnMake&&(
              <button className="btn btn-ghost btn-xs" style={{color:"var(--blue)",borderColor:"rgba(96,165,250,.3)"}}
                onClick={()=>onReturnToVehicle(jobIdFilter.returnMake,jobIdFilter.returnModel,jobIdFilter.returnSearch)}>
                🚗 Return to Vehicle
              </button>
            )}
            <button className="btn btn-ghost btn-xs" onClick={()=>setJobIdFilter(null)}>✕ Clear filter</button>
          </div>
        )}
        {!kanbanView&&(<>
        <div className="tabs" style={{marginBottom:14,width:"fit-content",maxWidth:"100%",flexWrap:"wrap"}}>
          {[["__all__","All"],["Pending","🔵 Pending"],["Checkup","🔎 Checkup"],["In Progress","🟡 In Progress"],["Quoting","🟣 Quoting"],["Ordered","🔷 Ordered"],["Done","🟢 Done"],["Delivered","⚫ Delivered"]].map(([v,l])=>{
            const cnt=v==="__all__"?jobs.length:jobs.filter(j=>j.status===v).length;
            return <button key={v} className={`tab ${filterSt===v?"on":""}`} onClick={()=>setFilterSt(v)}>{l} <span style={{opacity:.6,fontSize:11}}>{cnt}</span></button>;
          })}
        </div>
        <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap",alignItems:"center"}}>
          <div style={{position:"relative",flex:"1 1 220px",maxWidth:320}}>
            <input className="inp" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search job, customer, plate..."/>
            {search&&<button onClick={()=>setSearch("")} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:16}}>✕</button>}
          </div>
          <select className="inp" value={sortBy} onChange={e=>setSortBy(e.target.value)} style={{flex:"0 0 auto",width:"auto",minWidth:160}}>
            <option value="date_desc">↓ Newest first</option>
            <option value="date_asc">↑ Oldest first</option>
            <option value="customer">A–Z Customer</option>
            <option value="job_id">Job #</option>
            <option value="make">Make / Model</option>
          </select>
          {!wsId&&wsProfiles.length>0&&(<>
            {wsCities.length>0&&(
              <select className="inp" value={filterCity} onChange={e=>{setFilterCity(e.target.value);setFilterWs("__all__");}} style={{flex:"0 0 auto",width:"auto",minWidth:140}}>
                <option value="__all__">🏙️ All Cities</option>
                {wsCities.map(c=><option key={c} value={c}>{c}</option>)}
              </select>
            )}
            {wsCountries.length>0&&(
              <select className="inp" value={filterCountry} onChange={e=>{setFilterCountry(e.target.value);setFilterWs("__all__");}} style={{flex:"0 0 auto",width:"auto",minWidth:150}}>
                <option value="__all__">🌍 All Countries</option>
                {wsCountries.map(c=><option key={c} value={c}>{c}</option>)}
              </select>
            )}
          </>)}
        </div>
        {filtered.length===0&&<div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{t.wsNoJobsFound}</div>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:14}}>
          {filtered.slice(jobPage*JOB_PAGE_SIZE,(jobPage+1)*JOB_PAGE_SIZE).map(j=>{
            const jItems=jobItems.filter(i=>i.job_id===j.id);
            const inv=jobInvoice(j.id);
            const jq=jobQuote(j.id);
            const total=jItems.reduce((s,i)=>s+(+i.total||0),0);
            const frontPhoto=wsVehicles.find(v=>v.id===j.workshop_vehicle_id)?.photo_front||"";
            const kst = kanbanSt(j);
            return (
              <div key={j.id} className="card card-hover" style={{padding:0,cursor:"pointer",borderLeft:`3px solid ${kst.color}`,overflow:"hidden",display:"flex",minHeight:110}}
                onClick={()=>{setJobDetailTab("menu");setActiveJob(j);setView("job");}}>
                {/* Front photo */}
                <div style={{width:64,flexShrink:0,background:"var(--surface2)",position:"relative",overflow:"hidden"}}>
                  {frontPhoto?(
                    <img src={toImgUrl(frontPhoto)} alt="car"
                      style={{width:"100%",height:"100%",objectFit:"cover",display:"block"}}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={e=>{const m=frontPhoto.match(/thumbnail[?]id=([^&]+)/)||frontPhoto.match(/[?&]id=([^&]+)/)||frontPhoto.match(/file\/d\/([^/?]+)/);if(m&&!e.target.src.includes("uc?export=view"))e.target.src=`https://drive.google.com/uc?export=view&id=${m[1]}`;else e.target.style.display="none";}}/>
                  ):(
                    <div style={{width:"100%",height:"100%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:28,color:"var(--border2)"}}>🚗</div>
                  )}
                </div>
                {/* Card content */}
                <div style={{flex:1,padding:"12px 14px",minWidth:0,display:"flex",flexDirection:"column",gap:0}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                    <div style={{minWidth:0}}>
                      <div style={{fontWeight:700,fontSize:15,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{j.customer_name||<span style={{color:"var(--text3)"}}>No name</span>}</div>
                      <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{j.customer_phone}</div>
                    </div>
                    <span className="badge" style={{background:kst.bg,color:kst.color,flexShrink:0,marginLeft:6,fontWeight:600}}>{kst.label}</span>
                  </div>
                  <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:6}}>
                    {j.vehicle_reg&&<span className="badge" style={{background:"var(--surface2)",color:"var(--text)",fontFamily:"DM Mono,monospace",fontSize:11,fontWeight:700}}>🚗 {j.vehicle_reg}</span>}
                    {j.vehicle_make&&<span className="badge" style={{background:"var(--surface2)",color:"var(--text2)",fontSize:11}}>{j.vehicle_make} {j.vehicle_model}</span>}
                    {j.vehicle_year&&<span className="badge" style={{background:"var(--surface2)",color:"var(--text3)",fontSize:11}}>{j.vehicle_year}</span>}
                  </div>
                  {j.return_reason&&<div style={{fontSize:11,color:"var(--yellow)",marginBottom:5}}>🔄 {j.return_reason.slice(0,50)}</div>}
                  {j.complaint&&<div style={{fontSize:13,fontWeight:700,color:"#fff",marginBottom:6,lineHeight:1.5,background:"#ef4444",borderRadius:7,padding:"6px 10px"}}>⚠️ {j.complaint}</div>}
                  {!wsId&&j.workshop_id&&(
                    <div style={{fontSize:11,color:"var(--text3)",marginBottom:5,display:"flex",alignItems:"center",gap:4}}>
                      <span style={{background:"rgba(255,154,92,.12)",color:"#ff7a2e",borderRadius:6,padding:"2px 7px",fontWeight:600,fontSize:11}}>🏪 {wsProfileMap[j.workshop_id]||j.workshop_id}</span>
                    </div>
                  )}
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",borderTop:"1px solid var(--border)",paddingTop:7,marginTop:"auto"}}>
                    <div style={{fontSize:11,color:"var(--text3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                      <code style={{fontFamily:"DM Mono,monospace"}}>{j.id}</code>
                      {j.mechanic&&<span style={{marginLeft:6}}>👷 {j.mechanic}</span>}
                    </div>
                    <div style={{display:"flex",gap:4,alignItems:"center",flexShrink:0,marginLeft:6}}>
                      {jq&&!inv&&(()=>{ const ex=quoteExpiry(jq); return ex
                        ? <span className="badge" style={{background:ex.bg,color:ex.color,fontSize:10}}>{ex.label}</span>
                        : <span className="badge" style={{background:"rgba(96,165,250,.12)",color:"var(--blue)",fontSize:10}}>{jq.status==="sent"?"📤 Quote sent":"📝 Quoted"}</span>; })()}
                      {inv&&<span className="badge" style={{background:"rgba(52,211,153,.12)",color:"var(--green)",fontSize:10}}>🧾 Invoiced</span>}
                      {total>0&&wsRole!=="mechanic"&&<span style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:14}}>{fmt(total)}</span>}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {filtered.length>JOB_PAGE_SIZE&&(
          <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:10,marginTop:16,flexWrap:"wrap"}}>
            <button className="btn btn-ghost btn-sm" disabled={jobPage===0} onClick={()=>setJobPage(p=>p-1)}>← Prev</button>
            <span style={{fontSize:12,color:"var(--text3)"}}>
              {jobPage*JOB_PAGE_SIZE+1}–{Math.min((jobPage+1)*JOB_PAGE_SIZE,filtered.length)} of {filtered.length}
            </span>
            <button className="btn btn-ghost btn-sm" disabled={(jobPage+1)*JOB_PAGE_SIZE>=filtered.length} onClick={()=>setJobPage(p=>p+1)}>Next →</button>
          </div>
        )}
        </>)}

        {/* ══════════════ KANBAN BOARD VIEW ══════════════ */}
        {kanbanView&&(()=>{
          const jInv = id => invoices.find(i=>i.job_id===id);

          // ── helpers ──────────────────────────────────────────
          const kq = kanbanSearch.trim().toLowerCase();
          const matchesWs = j => (wsId || filterWs==="__all__" || j.workshop_id===filterWs) && (!jobIdFilterSet || jobIdFilterSet.has(j.id));
          // job.vehicle_model often holds an internal catalog code (e.g. "BM001D"), not the
          // human-readable text ("F48 X1") shown on the card — resolve it the same way the
          // card badge does so a search for what's actually displayed finds a match.
          const resolvedModelOf = j => {
            const v = j.vehicle_model&&j.vehicle_make ? vehicles.find(v=>(v.code===j.vehicle_model||v.model===j.vehicle_model)&&normMake(v.make)===normMake(j.vehicle_make)) : null;
            return v ? v.model : j.vehicle_model;
          };
          const matchesDates = j => (!kanbanFrom||(j.date_in||"")>=kanbanFrom) && (!kanbanTo||(j.date_in||"")<=kanbanTo);
          const matchesSearch = j => matchesWs(j) && matchesDates(j) && (!kq || [j.customer_name,j.vehicle_reg,j.vehicle_make,j.vehicle_model,resolvedModelOf(j),j.complaint,j.notes,j.assigned_to].some(f=>(f||"").toLowerCase().includes(kq)));

          const highlight = (text) => {
            if(!kq||!text) return text;
            const i=String(text).toLowerCase().indexOf(kq);
            if(i===-1) return text;
            const s=String(text);
            return <>{s.slice(0,i)}<mark style={{background:"rgba(251,191,36,.45)",color:"inherit",borderRadius:2,padding:"0 1px"}}>{s.slice(i,i+kq.length)}</mark>{s.slice(i+kq.length)}</>;
          };

          const timeAgo = (dateStr) => {
            if(!dateStr) return null;
            const diffMs=Date.now()-new Date(dateStr).getTime();
            const diffMins=Math.floor(diffMs/60000);
            if(diffMins<60) return `${diffMins}m`;
            const diffHrs=Math.floor(diffMins/60);
            if(diffHrs<24) return `${diffHrs}h`;
            return `${Math.floor(diffHrs/24)}d`;
          };

          const STUCK_DAYS = {Pending:7,"In Progress":3,Done:2,Invoiced:5};
          const isStuck = (job) => {
            if(!job.updated_at||job.is_problem) return false;
            const days=Math.floor((Date.now()-new Date(job.updated_at).getTime())/86400000);
            const thresh=STUCK_DAYS[job.status]||999;
            return days>=thresh;
          };

          const patchJobField = async(job,field,value) => {
            await onSaveJob({...job,[field]:value});
          };

          const printJobSheet = (job) => {
            const items=jobItems.filter(i=>i.job_id===job.id);
            const inv=jInv(job.id);
            const sub=items.reduce((s,i)=>s+(+i.total||0),0);
            const ws=wsProfile?.name||"Workshop";
            const html=`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Job Sheet</title>
<style>body{font-family:Arial,sans-serif;margin:24px;color:#111;font-size:13px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:16px 0 6px;border-bottom:1px solid #ccc;padding-bottom:3px}
table{width:100%;border-collapse:collapse;margin-top:6px}th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}
th{background:#f5f5f5;font-size:11px}td{font-size:12px}.right{text-align:right}
.badge{display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700}
@media print{body{margin:12px}button{display:none}}</style></head><body>
<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
  <div><h1>🔧 Job Sheet</h1><div style="font-size:11px;color:#555">${ws}</div></div>
  <div style="text-align:right;font-size:11px;color:#555">Printed: ${new Date().toLocaleString()}</div>
</div>
<table style="margin-bottom:0"><tbody>
<tr><td><b>Job ID</b></td><td>${job.id||"—"}</td><td><b>Date</b></td><td>${job.date_in||"—"}</td></tr>
<tr><td><b>Customer</b></td><td>${job.customer_name||"—"}</td><td><b>Phone</b></td><td>${job.customer_phone||"—"}</td></tr>
<tr><td><b>Reg</b></td><td><b style="font-size:15px">${job.vehicle_reg||"—"}</b></td><td><b>Vehicle</b></td><td>${[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")||"—"}</td></tr>
<tr><td><b>KM</b></td><td>${job.mileage||"—"}</td><td><b>Status</b></td><td>${job.status||"—"}</td></tr>
<tr><td><b>Complaint</b></td><td colspan="3">${job.complaint||"—"}</td></tr>
${job.notes?`<tr><td><b>Note</b></td><td colspan="3">${job.notes}</td></tr>`:""}
${job.assigned_to?`<tr><td><b>Mechanic</b></td><td colspan="3">${job.assigned_to}</td></tr>`:""}
${job.due_date?`<tr><td><b>Due Date</b></td><td colspan="3">${job.due_date}</td></tr>`:""}
</tbody></table>
${items.length>0?`<h2>Items</h2><table><thead><tr><th>Description</th><th>Type</th><th class="right">Qty</th><th class="right">Unit</th><th class="right">Total</th></tr></thead><tbody>${items.map(it=>`<tr><td>${it.description||it.part_name||"—"}</td><td>${it.item_type||"part"}</td><td class="right">${it.qty}</td><td class="right">${it.unit_price||0}</td><td class="right"><b>${it.total||0}</b></td></tr>`).join("")}</tbody></table><div style="text-align:right;margin-top:8px;font-size:14px"><b>Total: ${C} ${sub.toLocaleString(undefined,{minimumFractionDigits:2})}</b></div>`:""}
${inv?`<h2>Invoice</h2><p>Status: <b>${inv.status}</b> · Total: <b>${C} ${(+inv.total||0).toLocaleString(undefined,{minimumFractionDigits:2})}</b></p>`:""}
<div style="margin-top:24px;border-top:1px solid #ddd;padding-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:16px">
  <div><div style="font-size:11px;color:#555;margin-bottom:24px">Customer Signature</div><div style="border-top:1px solid #999;width:180px"></div></div>
  <div><div style="font-size:11px;color:#555;margin-bottom:24px">Mechanic Signature</div><div style="border-top:1px solid #999;width:180px"></div></div>
</div>
<script>window.onload=()=>window.print();</script></body></html>`;
            const w=window.open("","_blank","width=820,height=960");
            if(w){w.document.write(html);w.document.close();}
          };

          // ── filter columns by search ──────────────────────────
          const bkCol   = wsBookings.filter(b=>b.status==="pending"||b.status==="confirmed");
          const pendCol = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&j.status==="Pending"&&matchesSearch(j));
          const checkupCol = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&j.status==="Checkup"&&matchesSearch(j));
          const wipCol  = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&j.status==="In Progress"&&matchesSearch(j));
          const quotingCol = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&j.status==="Quoting"&&matchesSearch(j));
          const orderedCol = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&j.status==="Ordered"&&matchesSearch(j));
          const doneCol = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&j.status==="Done"&&!jInv(j.id)&&matchesSearch(j));
          const invCol  = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&jInv(j.id)&&jInv(j.id)?.status!=="paid"&&matchesSearch(j));
          const paidCol = jobs.filter(j=>!j.is_problem&&!j.is_cancelled&&jInv(j.id)?.status==="paid"&&matchesSearch(j));
          const probCol = jobs.filter(j=>j.is_problem&&!j.is_cancelled&&matchesSearch(j));
          const cancelCol = jobs.filter(j=>j.is_cancelled&&matchesSearch(j));

          const COLS = [
            {id:"booking",  label:t.wsColBooking||"Booking",          hint:t.wsColBookingHint||"Confirm & create job",   color:"#60a5fa", items:bkCol,   type:"booking"},
            {id:"pending",  label:t.wsColPending||"Pending",           hint:t.wsColPendingHint||"Waiting to start",       color:"#a78bfa", items:pendCol, type:"job", nextStatus:"In Progress", nextLabel:t.wsBtnStart||"▶ Start"},
            {id:"checkup",  label:t.wsColCheckup||"Checkup",           hint:t.wsColCheckupHint||"Inspection only — no repair", color:"#38bdf8", items:checkupCol, type:"job"},
            {id:"wip",      label:t.wsColInProgress||"In Progress",       hint:t.wsColInProgressHint||"Add quote + do the work",color:"#fbbf24", items:wipCol,  type:"job", nextStatus:"Done",        nextLabel:t.wsBtnMarkDone||"✓ Mark Done"},
            {id:"quoting",  label:t.wsColQuoting||"Quoting",           hint:t.wsColQuotingHint||"Waiting on supplier prices", color:"#a78bfa", items:quotingCol, type:"job", nextStatus:"Done", nextLabel:t.wsBtnMarkDone||"✓ Mark Done"},
            {id:"ordered",  label:t.wsColOrdered||"Ordered",           hint:t.wsColOrderedHint||"Parts on order",         color:"#818cf8", items:orderedCol, type:"job", nextStatus:"Done", nextLabel:t.wsBtnMarkDone||"✓ Mark Done"},
            {id:"done",     label:t.wsColDone||"Done",              hint:t.wsColDoneHint||"Create invoice",          color:"#34d399", items:doneCol, type:"job"},
            {id:"invoiced", label:t.wsColInvoiced||"Invoiced",          hint:t.wsColInvoicedHint||"Collect payment",         color:"#ff7a2e", items:invCol,  type:"job"},
            {id:"paid",     label:t.wsColPaid||"Payment Received",  hint:t.wsColPaidHint||"Job complete ✓",          color:"#10b981", items:paidCol, type:"job"},
            {id:"problem",  label:t.wsColProblem||"Problem Job",       hint:t.wsColProblemHint||"Needs attention",         color:"#f87171", items:probCol, type:"job"},
            {id:"cancelled",label:t.wsColCancelled||"Cancelled",         hint:t.wsColCancelledHint||"Customer didn't proceed", color:"#ef4444", items:cancelCol, type:"job"},
            ...(wsRole==="mechanic"?[]:[
              {id:"carforsale",  label:"For Sale Cars",   hint:"Offers to buy — on sale",   color:"#0ea5e9", items:carSalesList("forsale",buyoutRows,jobs).filter(c=>matchesSearch(c.job||{})||!c.job), type:"car"},
              {id:"carsold",     label:"Sold Cars",       hint:"Sale completed",            color:"#22c55e", items:carSalesList("sold",buyoutRows,jobs).filter(c=>matchesSearch(c.job||{})||!c.job), type:"car"},
              {id:"carcancelled",label:"Cancelled Sales", hint:"Customer didn't sell",      color:"#f43f5e", items:carSalesList("cancelled",buyoutRows,jobs).filter(c=>matchesSearch(c.job)), type:"car"},
            ]),
          ];

          const BkCard = ({b}) => (
            <div className="kb-card" style={{marginBottom:8}}>
              <div style={{height:3,background:"#60a5fa"}}/>
              <div style={{padding:"10px 11px"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:4,marginBottom:5}}>
                  <code style={{fontFamily:"DM Mono,monospace",fontWeight:700,fontSize:13,color:"#60a5fa"}}>{b.vehicle_reg||"—"}</code>
                  {b.preferred_date&&<span style={{fontSize:10,color:"#60a5fa",background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.22)",borderRadius:99,padding:"2px 7px",flexShrink:0,whiteSpace:"nowrap"}}>📅 {b.preferred_date}</span>}
                </div>
                <div style={{fontWeight:700,fontSize:13,marginBottom:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{b.customer_name}</div>
                <div style={{fontSize:11,color:"var(--text3)",marginBottom:6}}>{b.customer_phone}</div>
                {b.complaint&&<div style={{fontSize:11,color:"var(--text2)",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:6,padding:"3px 8px",marginBottom:7,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>🔧 {b.complaint}</div>}
                {[b.photo_1,b.photo_2,b.photo_3].filter(Boolean).length>0&&(
                  <div style={{display:"flex",gap:4,marginBottom:7}}>
                    {[b.photo_1,b.photo_2,b.photo_3].filter(Boolean).map((url,i)=>(
                      <a key={i} href={url} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>
                        <img src={url} alt="" style={{width:44,height:44,objectFit:"cover",borderRadius:7,border:"1px solid var(--border)"}} onError={e=>{e.target.style.display="none";}}/>
                      </a>
                    ))}
                  </div>
                )}
                <button className="btn btn-primary btn-sm" style={{width:"100%",fontSize:11,padding:"5px 0"}}
                  onClick={()=>confirmBooking(b)}>+ Create Job</button>
              </div>
            </div>
          );

          const DRAGGABLE_COLS = ["pending","wip","done","problem","cancelled"];
          const DROP_TARGET_COLS = ["pending","wip","done","problem","cancelled"];

          const handleDragStart = (job, col) => {
            dragJobRef.current = {job, srcColId: col.id};
          };
          const handleDragEnd = () => {
            dragJobRef.current = null;
            setDragOverColId(null);
          };
          const handleDragOver = (e, colId) => {
            if (!dragJobRef.current) return;
            if (!DROP_TARGET_COLS.includes(colId)) return;
            e.preventDefault();
            setDragOverColId(colId);
          };
          const handleDragLeave = (colId) => {
            setDragOverColId(c => c === colId ? null : c);
          };
          const handleDrop = async (e, col) => {
            e.preventDefault();
            setDragOverColId(null);
            const drag = dragJobRef.current;
            dragJobRef.current = null;
            if (!drag || !DROP_TARGET_COLS.includes(col.id)) return;
            const {job, srcColId} = drag;
            if (srcColId === col.id) return;

            if (col.id === "problem") {
              flagProblem(job);
            } else if (col.id === "cancelled") {
              cancelJob(job);
            } else if (col.id === "pending") {
              await onSaveJob({...job, is_problem:false, is_cancelled:false, status:"Pending"});
            } else if (col.id === "wip") {
              await onSaveJob({...job, is_problem:false, is_cancelled:false, status:"In Progress"});
            } else if (col.id === "done") {
              if (!job.is_problem && srcColId === "wip" && !jobQuote(job.id)) return;
              await onSaveJob({...job, is_problem:false, is_cancelled:false, status:"Done"});
            }
          };

          const JobCard = ({job, col}) => {
            const inv = jInv(job.id);
            const fp  = wsVehicles.find(v=>v.id===job.workshop_vehicle_id)?.photo_front||"";
            const srcBk = wsBookings.find(bk=>bk.id===job.booking_id);
            const isBkDateEditing = kanbanBkDateEdit?.jobId===job.id;
            const canFlag   = col.id!=="paid"&&col.id!=="problem"&&col.id!=="cancelled";
            const canUnflag = col.id==="problem";
            const canCancel   = col.id!=="paid"&&col.id!=="problem"&&col.id!=="cancelled";
            const canUncancel = col.id==="cancelled";
            const canInvoice= col.id==="done";
            const isDraggable = !wsLocked && DRAGGABLE_COLS.includes(col.id);
            const stuck = isStuck(job);
            const elapsed = timeAgo(job.updated_at);
            const isOverdue = job.due_date && new Date(job.due_date)<new Date() && col.id!=="paid";
            const isNoteEditing = kanbanNoteEdit?.jobId===job.id;
            const isDueEditing  = kanbanDueEdit?.jobId===job.id;
            const isAssignEditing = kanbanAssignEdit?.jobId===job.id;
            // colour-coded mechanic initials
            const mechanic = job.assigned_to||"";
            const mechInitials = mechanic.trim().split(/\s+/).map(w=>w[0]||"").slice(0,2).join("").toUpperCase();
            const mechColor = mechanic ? "#"+Math.abs(mechanic.split("").reduce((h,c)=>h*31+c.charCodeAt(0),0)&0xffffff).toString(16).padStart(6,"0").slice(0,6) : null;
            return (
              <div className="kb-card"
                draggable={isDraggable}
                onDragStart={isDraggable ? ()=>handleDragStart(job,col) : undefined}
                onDragEnd={isDraggable ? handleDragEnd : undefined}
                style={{cursor: isDraggable ? "grab" : undefined, outline: isOverdue?"2px solid #f87171":"none", outlineOffset:1}}
                onClick={()=>{setJobDetailTab("menu");setActiveJob(job);setView("job");}}>
                <div style={{height:3,background:isOverdue?"#f87171":col.color}}/>

                {/* ── Car photo (toggleable) ── */}
                {showKanbanPhotos&&(
                  <div style={{position:"relative",height:90,background:"var(--surface2)",overflow:"hidden"}}>
                    {fp
                      ? <>
                          <img src={toImgUrl(fp)} alt="car" style={{width:"100%",height:"100%",objectFit:"contain",display:"block"}}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={e=>{e.target.style.display="none";}}/>
                          <div style={{position:"absolute",inset:0,background:"linear-gradient(to top,rgba(0,0,0,.4) 0%,transparent 60%)"}}/>
                        </>
                      : <div style={{height:"100%",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:3,background:"linear-gradient(135deg,var(--surface2) 0%,var(--surface3) 100%)"}}>
                          <svg width="42" height="25" viewBox="0 0 38 22" fill="none" xmlns="http://www.w3.org/2000/svg" style={{opacity:.2}}>
                            <rect x="1" y="9" width="36" height="11" rx="3" fill="currentColor"/>
                            <path d="M7 9L11 2h16l4 7" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                            <circle cx="9" cy="19" r="3" fill="var(--surface2)" stroke="currentColor" strokeWidth="1.5"/>
                            <circle cx="29" cy="19" r="3" fill="var(--surface2)" stroke="currentColor" strokeWidth="1.5"/>
                          </svg>
                          <span style={{fontSize:9,color:"var(--text3)",fontWeight:600,letterSpacing:".08em",textTransform:"uppercase"}}>No Photo</span>
                        </div>
                    }
                    {job.vehicle_reg&&(
                      <div style={{position:"absolute",bottom:6,left:7,background:"rgba(0,0,0,.6)",backdropFilter:"blur(6px)",borderRadius:5,padding:"2px 8px",border:"1px solid rgba(255,255,255,.12)"}}>
                        <code style={{fontFamily:"DM Mono,monospace",fontWeight:700,fontSize:11,color:"#fff"}}>{highlight(job.vehicle_reg)}</code>
                      </div>
                    )}
                    {job.customer_name&&(
                      <div style={{position:"absolute",bottom:6,right:7,background:"rgba(0,0,0,.6)",backdropFilter:"blur(6px)",borderRadius:5,padding:"2px 8px",maxWidth:"55%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",border:"1px solid rgba(255,255,255,.1)"}}>
                        <span style={{fontWeight:700,fontSize:11,color:"#fff"}}>{highlight(job.customer_name)}</span>
                      </div>
                    )}
                    <div style={{position:"absolute",top:6,right:6,display:"flex",gap:3}} onClick={e=>e.stopPropagation()}>
                      {srcBk&&<span style={{padding:"2px 6px",background:"rgba(96,165,250,.9)",color:"#fff",borderRadius:4,fontSize:9,fontWeight:700,letterSpacing:".04em",backdropFilter:"blur(4px)"}}>🌐</span>}
                      {canFlag&&(
                        <button title="Flag as Problem" style={{padding:"2px 5px",border:"1px solid rgba(248,113,113,.35)",background:"rgba(0,0,0,.55)",color:"#f87171",borderRadius:4,cursor:"pointer",fontSize:10,lineHeight:1,backdropFilter:"blur(4px)"}}
                          onClick={e=>{e.stopPropagation();flagProblem(job);}}>⚠️</button>
                      )}
                      {canUnflag&&(
                        <button title="Return to previous stage" style={{padding:"2px 5px",border:"1px solid rgba(52,211,153,.35)",background:"rgba(0,0,0,.55)",color:"#34d399",borderRadius:4,cursor:"pointer",fontSize:10,lineHeight:1,backdropFilter:"blur(4px)"}}
                          onClick={e=>{e.stopPropagation();unflagProblem(job);}}>↩</button>
                      )}
                      {canCancel&&(
                        <button title="Cancel job — customer didn't proceed" style={{padding:"2px 5px",border:"1px solid rgba(239,68,68,.4)",background:"rgba(0,0,0,.55)",color:"#ef4444",borderRadius:4,cursor:"pointer",fontSize:10,fontWeight:700,lineHeight:1,backdropFilter:"blur(4px)"}}
                          onClick={e=>{e.stopPropagation();if(window.confirm(`Cancel job ${job.id} for ${job.customer_name}? Customer didn't proceed.`))cancelJob(job);}}>✕</button>
                      )}
                      {canUncancel&&(
                        <button title="Reopen — return to previous stage" style={{padding:"2px 5px",border:"1px solid rgba(52,211,153,.35)",background:"rgba(0,0,0,.55)",color:"#34d399",borderRadius:4,cursor:"pointer",fontSize:10,lineHeight:1,backdropFilter:"blur(4px)"}}
                          onClick={e=>{e.stopPropagation();uncancelJob(job);}}>↩</button>
                      )}
                      <button title="More actions" style={{padding:"2px 5px",border:"1px solid rgba(255,255,255,.25)",background:"rgba(0,0,0,.55)",color:"#fff",borderRadius:4,cursor:"pointer",fontSize:10,lineHeight:1,backdropFilter:"blur(4px)"}}
                        onClick={e=>{e.stopPropagation();setExpandedActions(x=>x===job.id?null:job.id);}}>⋯</button>
                    </div>
                    {/* ── date opened badge ── */}
                    <div style={{position:"absolute",top:6,left:7,display:"flex",gap:3}}>
                      {job.date_in&&<span style={{padding:"1px 5px",background:"rgba(0,0,0,.55)",backdropFilter:"blur(4px)",borderRadius:4,fontSize:9,fontWeight:700,color:stuck?"#f87171":"#fff"}}>
                        {stuck?"⏰":""}{job.date_in}
                      </span>}
                    </div>
                    {/* ── cancelled stamp over the car photo ── */}
                    {job.is_cancelled&&(
                      <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",pointerEvents:"none"}}>
                        <div style={{transform:"rotate(-12deg)",border:"3px solid #ef4444",borderRadius:7,padding:"5px 14px",
                          color:"#ef4444",fontWeight:900,fontSize:16,letterSpacing:".16em",
                          fontFamily:"DM Mono,monospace",textTransform:"uppercase",lineHeight:1,
                          background:"rgba(255,255,255,.78)",userSelect:"none"}}>
                          Cancelled
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div style={{padding:"8px 10px"}}>
                  {/* inspection-pending banner — deliberately loud (matches the complaint
                      badge's styling below) since this is the thing that keeps getting
                      skipped with no visible consequence anywhere else on the board */}
                  {!job.is_cancelled&&(()=>{ const pend=checklistPendingFor(job.id); return pend>0&&(
                    <div style={{fontSize:10,fontWeight:800,color:"var(--red)",marginBottom:5,background:"rgba(248,113,113,.12)",border:"1px solid var(--red)",borderRadius:6,padding:"3px 8px",display:"flex",alignItems:"center",justifyContent:"center",gap:5,animation:pend===CHECKLIST_ITEMS.length?"pulseWarn 1.6s ease-in-out infinite":undefined}}>
                      📋 {t?.wsInspection||"Inspection"}: {CHECKLIST_ITEMS.length-pend}/{CHECKLIST_ITEMS.length}
                    </div>
                  );})()}
                  {/* workshop badge — admin viewing all workshops */}
                  {!wsId&&job.workshop_id&&(
                    <div style={{textAlign:"center",marginBottom:5}}>
                      <span style={{display:"inline-block",fontSize:9,fontWeight:700,color:"#ff7a2e",background:"rgba(255,154,92,.12)",border:"1px solid rgba(255,154,92,.25)",borderRadius:99,padding:"1px 9px",letterSpacing:".03em",maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                        🏪 {wsProfileMap[job.workshop_id]||job.workshop_id}
                      </span>
                    </div>
                  )}

                  {/* vehicle + time badges when photos hidden */}
                  {!showKanbanPhotos&&(
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5}}>
                      {job.vehicle_reg&&<code style={{fontFamily:"DM Mono,monospace",fontWeight:700,fontSize:12,color:col.color}}>{highlight(job.vehicle_reg)}</code>}
                      <div style={{display:"flex",gap:3,marginLeft:"auto"}}>
                        {elapsed&&<span style={{padding:"1px 5px",background:stuck?"rgba(248,113,113,.2)":"var(--surface3)",borderRadius:4,fontSize:9,fontWeight:700,color:stuck?"#f87171":"var(--text3)"}}>{stuck?"⏰":""}{elapsed}</span>}
                        {canFlag&&<button title="Flag as Problem" style={{padding:"2px 5px",border:"none",background:"transparent",color:"#f87171",cursor:"pointer",fontSize:10,lineHeight:1}} onClick={e=>{e.stopPropagation();flagProblem(job);}}>⚠️</button>}
                        {canUnflag&&<button title="Unflag" style={{padding:"2px 5px",border:"none",background:"transparent",color:"#34d399",cursor:"pointer",fontSize:10,lineHeight:1}} onClick={e=>{e.stopPropagation();unflagProblem(job);}}>↩</button>}
                        {canCancel&&<button title="Cancel job — customer didn't proceed" style={{padding:"2px 5px",border:"none",background:"transparent",color:"#ef4444",cursor:"pointer",fontSize:10,fontWeight:700,lineHeight:1}} onClick={e=>{e.stopPropagation();if(window.confirm(`Cancel job ${job.id} for ${job.customer_name}? Customer didn't proceed.`))cancelJob(job);}}>✕</button>}
                        {canUncancel&&<button title="Reopen — return to previous stage" style={{padding:"2px 5px",border:"none",background:"transparent",color:"#34d399",cursor:"pointer",fontSize:10,lineHeight:1}} onClick={e=>{e.stopPropagation();uncancelJob(job);}}>↩</button>}
                        <button title="More actions" style={{padding:"2px 5px",border:"none",background:"transparent",color:"var(--text3)",cursor:"pointer",fontSize:10,lineHeight:1}}
                          onClick={e=>{e.stopPropagation();setExpandedActions(x=>x===job.id?null:job.id);}}>⋯</button>
                      </div>
                    </div>
                  )}

                  {/* vehicle make/model */}
                  {(job.vehicle_make||job.vehicle_model||job.vehicle_year)&&(()=>{
                    const _jv=job.vehicle_model&&job.vehicle_make?vehicles.find(v=>(v.code===job.vehicle_model||v.model===job.vehicle_model)&&normMake(v.make)===normMake(job.vehicle_make)):null;
                    const dispModel=_jv?_jv.model:job.vehicle_model;
                    return(
                    <div style={{textAlign:"center",marginBottom:5}}>
                      <span style={{display:"inline-block",fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.2)",borderRadius:99,padding:"2px 10px",letterSpacing:".03em",textTransform:"uppercase",maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                        {highlight([job.vehicle_year,job.vehicle_make,dispModel].filter(Boolean).join(" "))}
                      </span>
                    </div>
                    );
                  })()}

                  {/* cancelled stamp in card body — only when photos are hidden (otherwise it sits on the photo) */}
                  {job.is_cancelled&&!showKanbanPhotos&&(
                    <div style={{display:"flex",justifyContent:"center",marginBottom:5,marginTop:2}}>
                      <div style={{transform:"rotate(-8deg)",border:"2.5px solid #ef4444",borderRadius:7,padding:"4px 12px",
                        color:"#ef4444",fontWeight:900,fontSize:13,letterSpacing:".14em",opacity:.8,
                        fontFamily:"DM Mono,monospace",textTransform:"uppercase",lineHeight:1,
                        background:"rgba(239,68,68,.05)",userSelect:"none",pointerEvents:"none"}}>
                        Cancelled
                      </div>
                    </div>
                  )}

                  {/* complaint */}
                  {job.complaint&&<div style={{fontSize:11,fontWeight:700,color:"#fff",marginBottom:4,background:"#ef4444",borderRadius:6,padding:"3px 8px",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>⚠️ {highlight(job.complaint)}</div>}

                  {/* due date badge */}
                  {job.due_date&&!isDueEditing&&(
                    <div style={{fontSize:10,fontWeight:700,marginBottom:4,padding:"2px 7px",background:isOverdue?"rgba(248,113,113,.18)":"rgba(96,165,250,.1)",border:`1px solid ${isOverdue?"rgba(248,113,113,.4)":"rgba(96,165,250,.25)"}`,borderRadius:5,color:isOverdue?"#f87171":"var(--blue)",display:"flex",justifyContent:"space-between",alignItems:"center"}}
                      onClick={e=>e.stopPropagation()}>
                      <span>{isOverdue?"🔴":"📅"} {job.due_date}</span>
                    </div>
                  )}

                  {/* inline due date editor */}
                  {isDueEditing&&(
                    <div style={{marginBottom:4}} onClick={e=>e.stopPropagation()}>
                      <input type="date" defaultValue={job.due_date||""} autoFocus
                        style={{width:"100%",padding:"4px 6px",border:"1px solid var(--border)",borderRadius:5,background:"var(--surface)",color:"var(--text1)",fontSize:11}}
                        onBlur={async e=>{
                          const v=e.target.value;
                          setKanbanDueEdit(null);
                          if(v!==job.due_date) await patchJobField(job,"due_date",v||null);
                        }}
                        onChange={()=>{}}/>
                    </div>
                  )}

                  {/* notes */}
                  {job.notes&&!isNoteEditing&&<div style={{fontSize:10,color:"#b45309",fontWeight:700,fontStyle:"italic",marginBottom:4,padding:"3px 7px",background:"rgba(251,191,36,.18)",border:"1px solid rgba(251,191,36,.35)",borderRadius:5,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>📝 {highlight(job.notes)}</div>}

                  {/* inline note editor */}
                  {isNoteEditing&&(
                    <div style={{marginBottom:4}} onClick={e=>e.stopPropagation()}>
                      <input autoFocus defaultValue={kanbanNoteEdit.draft}
                        style={{width:"100%",padding:"4px 6px",border:"1px solid var(--border)",borderRadius:5,background:"var(--surface)",color:"var(--text1)",fontSize:11}}
                        placeholder="Add a note…"
                        onBlur={async e=>{
                          const v=e.target.value.trim();
                          setKanbanNoteEdit(null);
                          if(v!==job.notes) await patchJobField(job,"notes",v||null);
                        }}
                        onKeyDown={async e=>{
                          if(e.key==="Enter"){const v=e.target.value.trim();setKanbanNoteEdit(null);if(v!==job.notes)await patchJobField(job,"notes",v||null);}
                          if(e.key==="Escape") setKanbanNoteEdit(null);
                        }}/>
                    </div>
                  )}

                  {/* mechanic badge + inline assign editor */}
                  {isAssignEditing?(
                    <div style={{marginBottom:4}} onClick={e=>e.stopPropagation()}>
                      <input autoFocus defaultValue={kanbanAssignEdit.draft}
                        style={{width:"100%",padding:"4px 6px",border:"1px solid var(--border)",borderRadius:5,background:"var(--surface)",color:"var(--text1)",fontSize:11}}
                        placeholder="Mechanic name…"
                        onBlur={async e=>{
                          const v=e.target.value.trim();
                          setKanbanAssignEdit(null);
                          if(v!==job.assigned_to) await patchJobField(job,"assigned_to",v||null);
                        }}
                        onKeyDown={async e=>{
                          if(e.key==="Enter"){const v=e.target.value.trim();setKanbanAssignEdit(null);if(v!==job.assigned_to)await patchJobField(job,"assigned_to",v||null);}
                          if(e.key==="Escape") setKanbanAssignEdit(null);
                        }}/>
                    </div>
                  ):mechanic&&(
                    <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:4,fontSize:10,color:"var(--text2)"}}
                      onClick={e=>e.stopPropagation()}>
                      <div style={{width:18,height:18,borderRadius:"50%",background:mechColor,color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,flexShrink:0}}>{mechInitials||"?"}</div>
                      <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{mechanic}</span>
                    </div>
                  )}

                  {/* booking date — editable, reschedules the source booking row */}
                  {srcBk&&(
                    isBkDateEditing ? (
                      <div style={{marginBottom:5}} onClick={e=>e.stopPropagation()}>
                        <input type="date" autoFocus defaultValue={srcBk.preferred_date||""}
                          style={{width:"100%",padding:"3px 6px",border:"1px solid var(--border)",borderRadius:5,background:"var(--surface)",color:"var(--text1)",fontSize:11}}
                          onBlur={async e=>{
                            const v=e.target.value;
                            setKanbanBkDateEdit(null);
                            if(v===(srcBk.preferred_date||"")) return;
                            await rescheduleBooking(srcBk,v);
                            if(srcBk.customer_phone&&window.confirm(`Notify ${srcBk.customer_name||"the customer"} of the new date via WhatsApp?`)){
                              window.open(bkWaLink({...srcBk,preferred_date:v},"reschedule"),"_blank");
                            }
                          }}/>
                      </div>
                    ) : (
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:6,fontSize:10,fontWeight:700,marginBottom:5,padding:"3px 7px",background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.25)",borderRadius:5,color:"var(--blue)",cursor:"pointer"}}
                        onClick={e=>{e.stopPropagation();setKanbanBkDateEdit({jobId:job.id});}}>
                        <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>🌐 {srcBk.preferred_date?`${t?.wsBooked||"Booked"}: ${srcBk.preferred_date}`:(t?.wsNoDateSelected||"No date selected")}</span>
                        <span>✏️</span>
                      </div>
                    )
                  )}

                  {/* quotation sent / expiry badges (open quotes only, before an invoice exists) */}
                  {!inv&&wsRole!=="mechanic"&&(()=>{
                    const jq=jobQuote(job.id);
                    if(!jq||["accepted","declined","converted"].includes(jq.status)) return null;
                    const ex=quoteExpiry(jq);
                    const sy=quoteSync(jq,jobItems.filter(i=>i.job_id===job.id));
                    return (
                      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:5}}>
                        {sy?.changed&&<span className="badge" style={{fontSize:10,background:"rgba(248,113,113,.15)",color:"var(--red)",fontWeight:700}}>⚠️ Parts changed</span>}
                        <span className="badge" style={{fontSize:10,background:jq.status==="sent"?"rgba(96,165,250,.15)":"var(--surface2)",color:jq.status==="sent"?"var(--blue)":"var(--text3)"}}>
                          {jq.status==="sent"?"📤 Quote sent":"📝 Quote draft"}
                        </span>
                        {ex&&<span className="badge" style={{fontSize:10,background:ex.bg,color:ex.color,fontWeight:700}}>{ex.label}</span>}
                      </div>
                    );
                  })()}

                  {/* invoice total — hidden in Payment Received column (PAID stamp already says it) */}
                  {inv&&wsRole!=="mechanic"&&col.id!=="paid"&&(
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:11,marginBottom:5,padding:"4px 8px",background:"var(--surface2)",borderRadius:6,border:"1px solid var(--border)"}}>
                      <span style={{color:"var(--text3)",fontWeight:500}}>{t?.wsBtnInvoice||"Invoice"}</span>
                      <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:13,color:inv.status==="paid"?"#10b981":inv.status==="partial"?"#fbbf24":"#f87171"}}>{fmt(inv.total)}</span>
                    </div>
                  )}

                  {/* quick-action icon row — opened via the ⋯ button in the card header */}
                  {expandedActions===job.id&&(
                    <div style={{display:"flex",gap:3,marginBottom:4,marginTop:2}} onClick={e=>e.stopPropagation()}>
                      <button title="Quick note" style={{flex:1,padding:"3px 0",border:"1px solid var(--border)",borderRadius:5,background:job.notes?"rgba(251,191,36,.15)":"transparent",cursor:"pointer",fontSize:11}}
                        onClick={()=>setKanbanNoteEdit({jobId:job.id,draft:job.notes||""})}>📝</button>
                      <button title="Set due date" style={{flex:1,padding:"3px 0",border:"1px solid var(--border)",borderRadius:5,background:job.due_date?"rgba(96,165,250,.15)":"transparent",cursor:"pointer",fontSize:11}}
                        onClick={()=>setKanbanDueEdit({jobId:job.id})}>📅</button>
                      <button title="Assign mechanic" style={{flex:1,padding:"3px 0",border:"1px solid var(--border)",borderRadius:5,background:job.assigned_to?"rgba(52,211,153,.15)":"transparent",cursor:"pointer",fontSize:11}}
                        onClick={()=>setKanbanAssignEdit({jobId:job.id,draft:job.assigned_to||""})}>👤</button>
                      <button title="Print job sheet" style={{flex:1,padding:"3px 0",border:"1px solid var(--border)",borderRadius:5,background:"transparent",cursor:"pointer",fontSize:11}}
                        onClick={()=>printJobSheet(job)}>🖨️</button>
                      {wsRole==="main"&&!wsLocked&&<button title="Delete job" style={{flex:1,padding:"3px 0",border:"1px solid var(--border)",borderRadius:5,background:"transparent",cursor:"pointer",fontSize:11,color:"var(--red)"}}
                        onClick={()=>{if(window.confirm(`Delete job ${job.id} for ${job.customer_name}?\n\nThis cannot be undone.`))onDeleteJob(job.id);}}>🗑</button>}
                      <button title="Hide actions" style={{flex:"0 0 auto",padding:"3px 7px",border:"1px solid var(--border)",borderRadius:5,background:"transparent",cursor:"pointer",fontSize:11,color:"var(--text3)"}}
                        onClick={()=>setExpandedActions(null)}>✕</button>
                    </div>
                  )}

                  {/* status action buttons */}
                  {!wsLocked&&(col.nextStatus||canInvoice||col.id==="wip"||col.id==="invoiced")&&(
                    <div style={{marginTop:2}} onClick={e=>e.stopPropagation()}>
                      {col.id==="wip"&&(
                        <button className="btn btn-xs btn-ghost" style={{width:"100%",fontSize:10,padding:"5px 0",marginBottom:3}}
                          onClick={()=>{ setJobDetailTab("menu"); setActiveJob(job); setView("job"); }}>📝 Quote</button>
                      )}
                      {col.nextStatus&&(()=>{
                        const hasQuote = col.id==="wip" ? !!jobQuote(job.id) : true;
                        return (<>
                          <button className="btn btn-xs" style={{width:"100%",fontSize:10,padding:"5px 0",marginTop:col.id==="wip"?3:0,opacity:hasQuote?1:0.45,cursor:hasQuote?"pointer":"not-allowed"}}
                            disabled={!hasQuote}
                            onClick={()=>hasQuote&&moveJobStatus(job,col.nextStatus)}>{col.nextLabel}</button>
                          {!hasQuote&&<div style={{fontSize:9,color:"var(--yellow)",textAlign:"center",marginTop:2}}>⚠ Quote required</div>}
                        </>);
                      })()}
                      {col.id==="pending"&&(
                        <button className="btn btn-xs btn-ghost" style={{width:"100%",fontSize:10,padding:"5px 0",marginTop:3,color:"#38bdf8"}}
                          onClick={()=>moveJobStatus(job,"Checkup")}>{t.wsBtnCheckupOnly||"🔍 Checkup Only"}</button>
                      )}
                      {col.id==="checkup"&&(
                        <button className="btn btn-xs btn-ghost" style={{width:"100%",fontSize:10,padding:"5px 0",marginTop:3}}
                          onClick={()=>moveJobStatus(job,"In Progress")}>🔧 Start Repair</button>
                      )}
                      {canInvoice&&(
                        <button className="btn btn-xs btn-primary" style={{width:"100%",fontSize:10,padding:"5px 0"}}
                          onClick={()=>{ setKanbanInvJob(job); setTimeout(()=>kanbanInvPanelRef.current?.scrollIntoView({behavior:"smooth",block:"start"}),80); }}>🧾 {t?.wsBtnInvoice||"Invoice"}</button>
                      )}
                      {col.id==="invoiced"&&wsRole!=="mechanic"&&(
                        <button className="btn btn-xs btn-success" style={{width:"100%",fontSize:10,padding:"5px 0"}}
                          onClick={()=>setKanbanPayJob(job)}>💳 Payment</button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          };

          // currentlyCollapsed = what the user sees, which includes auto-collapse of
          // empty columns — keying off displayed state stops a click on an auto-collapsed
          // column from adding it to the manual set (it would then stay hidden even after
          // items arrive).
          const toggleCollapse = (colId, currentlyCollapsed) => {
            setCollapsedCols(prev=>{
              const next=new Set(prev);
              if(currentlyCollapsed) next.delete(colId); else next.add(colId);
              try{localStorage.setItem("ws_kanban_collapsed",JSON.stringify([...next]));}catch{}
              return next;
            });
          };

          return (<>
            {jobsLoading&&(
              <div style={{marginBottom:10}}>
                <div style={{height:4,borderRadius:99,background:"var(--surface2)",overflow:"hidden",position:"relative"}}>
                  <div style={{position:"absolute",top:0,bottom:0,width:"30%",borderRadius:99,background:"var(--accent)",animation:"kanbanBar 1.1s ease-in-out infinite"}}/>
                </div>
                {jobs.length===0&&<div style={{fontSize:11,color:"var(--text3)",marginTop:5,textAlign:"center"}}>Loading job cards — please wait before booking in or opening a car…</div>}
              </div>
            )}
            <div
              ref={kanbanScrollRef}
              className="kanban-scroll"
              style={{display:"flex",gap:8,overflowX:"auto",paddingBottom:24,alignItems:"flex-start",marginLeft:-4,marginRight:-4,paddingLeft:4,paddingRight:4,cursor:"grab"}}
              onMouseDown={e=>{
                const el=kanbanScrollRef.current;
                if(!el||e.button!==0) return;
                kDrag.current={on:true,x:e.pageX,sl:el.scrollLeft,moved:false};
                el.style.cursor="grabbing";
                el.style.userSelect="none";
              }}
              onMouseMove={e=>{
                if(!kDrag.current.on) return;
                const dx=e.pageX-kDrag.current.x;
                if(Math.abs(dx)>5) kDrag.current.moved=true;
                if(kanbanScrollRef.current) kanbanScrollRef.current.scrollLeft=kDrag.current.sl-dx;
              }}
              onMouseUp={()=>{
                kDrag.current.on=false;
                if(kanbanScrollRef.current){kanbanScrollRef.current.style.cursor="grab";kanbanScrollRef.current.style.userSelect="";}
              }}
              onMouseLeave={()=>{
                kDrag.current.on=false;
                if(kanbanScrollRef.current){kanbanScrollRef.current.style.cursor="grab";kanbanScrollRef.current.style.userSelect="";}
              }}
              onClickCapture={e=>{
                if(kDrag.current.moved){e.stopPropagation();kDrag.current.moved=false;}
              }}
            >
              {COLS.map(col=>{
                // Empty columns auto-collapse to a slim strip (except while the initial
                // load skeletons are showing — collapsing then would hide the loading UI).
                const showSkeletons=jobsLoading&&jobs.length===0;
                const isCollapsed=!showSkeletons&&(collapsedCols.has(col.id)||col.items.length===0||(hideFinished&&(col.id==="paid"||col.id==="cancelled")));
                if(isCollapsed) return (
                  <div key={col.id} style={{minWidth:34,maxWidth:34,flexShrink:0,display:"flex",flexDirection:"column",alignItems:"center",cursor:"pointer",paddingTop:6,gap:8,borderRadius:8,background:dragOverColId===col.id?`${col.color}30`:"transparent",outline:dragOverColId===col.id?`2px dashed ${col.color}`:"none",transition:"background .15s"}}
                    title={`Expand ${col.label}`}
                    onDragOver={e=>handleDragOver(e,col.id)}
                    onDragLeave={()=>handleDragLeave(col.id)}
                    onDrop={e=>handleDrop(e,col)}
                    onClick={()=>toggleCollapse(col.id,true)}>
                    <div style={{width:10,height:10,borderRadius:"50%",background:col.color,boxShadow:`0 0 8px ${col.color}`}}/>
                    <span style={{background:`${col.color}22`,color:col.color,borderRadius:99,padding:"3px 7px",fontSize:11,fontWeight:700}}>{col.items.length}</span>
                    <div style={{writingMode:"vertical-rl",transform:"rotate(180deg)",fontSize:11,fontWeight:700,color:"var(--text2)",letterSpacing:".05em",marginTop:4}}>{col.label}</div>
                  </div>
                );
                return (
                  <div key={col.id} style={{minWidth:kanbanColW,maxWidth:kanbanColW,flexShrink:0,display:"flex",flexDirection:"column"}}>
                    <div style={{borderRadius:"12px 12px 0 0",padding:"10px 14px",background:`linear-gradient(135deg,${col.color}1a 0%,${col.color}0a 100%)`,border:`1px solid ${col.color}35`,borderBottom:"none",display:"flex",alignItems:"center",justifyContent:"space-between",cursor:"pointer",userSelect:"none"}}
                      onClick={()=>toggleCollapse(col.id,false)} title="Click to collapse">
                      <div style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
                        <div style={{width:8,height:8,borderRadius:"50%",background:col.color,boxShadow:`0 0 8px ${col.color}`,flexShrink:0}}/>
                        <div style={{minWidth:0}}>
                          <div style={{fontWeight:700,fontSize:12,letterSpacing:".01em"}}>{col.label}</div>
                          {col.hint&&<div style={{fontSize:10,color:col.color,opacity:.75,marginTop:1,whiteSpace:"nowrap"}}>{col.hint}</div>}
                        </div>
                      </div>
                      <span style={{background:`${col.color}22`,color:col.color,borderRadius:99,padding:"2px 9px",fontSize:11,fontWeight:700,minWidth:22,textAlign:"center",flexShrink:0}}>{col.items.length}</span>
                    </div>
                    <div
                      onDragOver={e=>handleDragOver(e,col.id)}
                      onDragLeave={()=>handleDragLeave(col.id)}
                      onDrop={e=>handleDrop(e,col)}
                      style={{background: dragOverColId===col.id ? `${col.color}20` : `${col.color}07`, border:`1px solid ${dragOverColId===col.id ? col.color : `${col.color}25`}`,borderTop:"none",borderRadius:"0 0 12px 12px",padding:"8px 7px",minHeight:160,maxHeight:"calc(100vh - 240px)",overflowY:"auto",transition:"background .15s,border-color .15s"}}>
                      {col.items.length===0&&(jobsLoading&&jobs.length===0
                        ? <div style={{margin:"2px 0",display:"flex",flexDirection:"column",gap:6}}>
                            {[0,1].map(i=>(
                              <div key={i} style={{borderRadius:10,border:"1px solid var(--border)",padding:"10px 12px",animation:"skelPulse 1.4s ease-in-out infinite",animationDelay:`${i*0.2}s`}}>
                                <div style={{height:10,width:"60%",borderRadius:5,background:"var(--surface2)",marginBottom:7}}/>
                                <div style={{height:8,width:"85%",borderRadius:5,background:"var(--surface2)",marginBottom:5}}/>
                                <div style={{height:8,width:"45%",borderRadius:5,background:"var(--surface2)"}}/>
                              </div>
                            ))}
                          </div>
                        : <div style={{textAlign:"center",padding:"32px 10px",border:`1.5px dashed ${dragOverColId===col.id ? col.color : "var(--border2)"}`,borderRadius:10,margin:"2px 0",transition:"border-color .15s"}}>
                            <div style={{fontSize:24,marginBottom:6,opacity:.25}}>{col.id==="booking"?"🗓️":col.id==="paid"?"💳":col.id==="problem"?"⚠️":"📋"}</div>
                            <div style={{fontSize:11,color:"var(--text3)",fontStyle:"italic"}}>No items</div>
                          </div>
                      )}
                      {col.type==="booking"&&col.items.map(b=><BkCard key={b.id} b={b}/>)}
                      {col.type==="car"&&col.items.map(c=><CarSalesRow key={c.id} c={c} compact onOpenJob={(j)=>{setJobDetailTab("menu");setActiveJob(j);setView("job");}}/>)}
                      {col.type==="job"&&(()=>{
                        const shown=colVisibleCount[col.id]||KANBAN_PAGE_SIZE;
                        const remaining=col.items.length-shown;
                        return (<>
                          {col.items.slice(0,shown).map(j=><JobCard key={j.id} job={j} col={col}/>)}
                          {remaining>0&&(
                            <button className="btn btn-ghost btn-sm" style={{width:"100%",marginTop:4}}
                              onClick={()=>setColVisibleCount(p=>({...p,[col.id]:shown+KANBAN_PAGE_SIZE}))}>
                              ↓ Load {Math.min(remaining,KANBAN_PAGE_SIZE)} more ({remaining} left)
                            </button>
                          )}
                        </>);
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          </>);
        })()}

        {/* ── Kanban: invoice preview panel (scrolls into view) ── */}
        {kanbanView&&kanbanInvJob&&(()=>{
          const kItems = jobItems.filter(i=>i.job_id===kanbanInvJob.id);
          const sub    = kItems.reduce((s,i)=>s+(+i.total||0),0);
          const tax    = settings.vat_number ? sub*(settings.tax_rate||0)/100 : 0;
          const total  = sub+tax;
          return (
            <div ref={kanbanInvPanelRef} style={{marginTop:24,border:"2px solid var(--accent)",borderRadius:14,background:"var(--surface)",overflow:"hidden"}}>
              {/* Header */}
              <div style={{background:"var(--accent)",padding:"12px 18px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div>
                  <div style={{fontWeight:700,fontSize:16,color:"#fff"}}>🧾 Create Invoice</div>
                  <div style={{fontSize:12,color:"rgba(255,255,255,.8)",marginTop:2}}>
                    {kanbanInvJob.vehicle_reg} · {kanbanInvJob.customer_name}
                  </div>
                </div>
                <button style={{background:"rgba(255,255,255,.2)",border:"none",borderRadius:8,padding:"6px 12px",color:"#fff",cursor:"pointer",fontSize:13}}
                  onClick={()=>setKanbanInvJob(null)}>✕ Close</button>
              </div>
              <div style={{padding:18}}>
                {/* Items table */}
                {kItems.length>0?(
                  <div className="card" style={{overflow:"auto",marginBottom:16}}>
                    <table className="tbl" style={{width:"100%",minWidth:500}}>
                      <thead><tr>
                        <th>Description</th><th>Type</th>
                        <th style={{textAlign:"right"}}>Qty</th>
                        <th style={{textAlign:"right"}}>Unit Price</th>
                        <th style={{textAlign:"right"}}>Total</th>
                      </tr></thead>
                      <tbody>
                        {kItems.map(it=>(
                          <tr key={it.id}>
                            <td style={{fontSize:13}}>{it.description||it.part_name||"—"}</td>
                            <td><span className="badge" style={{fontSize:10,textTransform:"capitalize"}}>{it.item_type||"part"}</span></td>
                            <td style={{textAlign:"right",fontSize:13}}>{it.qty}</td>
                            <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif"}}>{fmt(it.unit_price||0)}</td>
                            <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:700}}>{fmt(it.total||0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ):(
                  <div className="card" style={{padding:16,color:"var(--text3)",fontSize:13,marginBottom:16}}>
                    No items on this job yet — you can still create the invoice and add items manually.
                  </div>
                )}
                {/* Totals */}
                <div style={{display:"flex",justifyContent:"flex-end",gap:20,marginBottom:20}}>
                  <div style={{textAlign:"right"}}>
                    <div style={{fontSize:11,color:"var(--text3)"}}>Subtotal</div>
                    <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:16}}>{fmt(sub)}</div>
                  </div>
                  {tax>0&&<div style={{textAlign:"right"}}>
                    <div style={{fontSize:11,color:"var(--text3)"}}>Tax ({settings.tax_rate}%)</div>
                    <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:16}}>{fmt(tax)}</div>
                  </div>}
                  <div style={{textAlign:"right"}}>
                    <div style={{fontSize:11,color:"var(--text3)"}}>Total</div>
                    <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:22,color:"var(--accent)"}}>{fmt(total)}</div>
                  </div>
                </div>
                {/* Create Invoice button */}
                <button className="btn btn-primary" style={{fontSize:15,padding:"11px 32px"}}
                  onClick={()=>setKanbanInvOpen(true)}>
                  ✅ Create Invoice
                </button>
              </div>
            </div>
          );
        })()}
      </>)}

      {/* ══════════════ CUSTOMERS TAB ══════════════ */}
      {wsTab==="customers"&&(
        <WsCustomersPage
          wsCustomers={wsCustomers} wsVehicles={wsVehicles} jobs={jobs}
          onSaveCustomer={onSaveWsCustomer} onDeleteCustomer={onDeleteWsCustomer}
          onSaveVehicle={onSaveWsVehicle} onDeleteVehicle={onDeleteWsVehicle}
          onOpenJob={(j)=>{ setWsTab("jobs"); setActiveJob(j); setView("job"); }}
          settings={settings} embedded wsLocked={wsLocked} t={t}/>
      )}

      {/* ══════════════ QUOTATIONS TAB ══════════════ */}
      {wsTab==="quotations"&&(<>
        <div style={{marginBottom:12,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <span style={{fontSize:13,color:"var(--text3)"}}>{quotes.length} quotation{quotes.length!==1?"s":""}</span>
        </div>
        {quotes.length===0
          ? <div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>No quotations yet — create one from a job card</div>
          : (()=>{
              const sorted=[...quotes].sort((a,b)=>new Date(b.quote_date)-new Date(a.quote_date));
              const QST_COLOR={draft:"var(--text3)",sent:"var(--blue)",accepted:"var(--green)",declined:"var(--red)",converted:"var(--text3)"};
              const QST_BG={draft:"rgba(100,116,139,.12)",sent:"rgba(96,165,250,.12)",accepted:"rgba(52,211,153,.12)",declined:"rgba(248,113,113,.12)",converted:"rgba(100,116,139,.08)"};
              return (<>
                {/* ── Desktop table ── */}
                <div className="hide-mobile" style={{background:"var(--surface2)",borderRadius:12,overflow:"auto",border:"1px solid var(--border)"}}>
                  <table className="tbl" style={{width:"100%",minWidth:700}}>
                    <thead><tr>
                      <th>Quote ID</th><th>Customer</th><th>Vehicle</th><th>Date</th><th>Valid Until</th><th style={{textAlign:"right"}}>Total</th><th>Status</th><th></th>
                    </tr></thead>
                    <tbody>
                      {sorted.map(q=>{
                        const j=jobs.find(jb=>jb.id===q.job_id);
                        return (
                          <tr key={q.id}>
                            <td><code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{q.id}</code></td>
                            <td><div style={{fontWeight:600}}>{q.quote_customer||j?.customer_name||"—"}</div><div style={{fontSize:11,color:"var(--text3)"}}>{q.quote_phone||j?.customer_phone}</div></td>
                            <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{q.vehicle_reg||j?.vehicle_reg||"—"}</code></td>
                            <td style={{fontSize:12}}>{q.quote_date}</td>
                            <td style={{fontSize:12,color:quoteExpiry(q)?.label==="⚠️ Expired"?"var(--red)":"var(--text2)"}}>{q.valid_until||"—"}</td>
                            <td style={{textAlign:"right",fontWeight:700,fontFamily:"Rajdhani,sans-serif",color:"var(--accent)"}}>{fmt(q.total)}</td>
                            <td><span className="badge" style={{background:QST_BG[q.status]||QST_BG.draft,color:QST_COLOR[q.status]||"var(--text3)",fontSize:11}}>{q.status}</span></td>
                            <td>
                              <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                                {j&&<button className="btn btn-ghost btn-xs" onClick={()=>{setActiveJob(j);setView("job");}}>Open Job</button>}
                                {j&&q.status==="accepted"&&!invoices.find(i=>i.job_id===q.job_id)&&(
                                  <button className="btn btn-primary btn-xs" onClick={()=>{const its=jobItems.filter(i=>i.job_id===q.job_id);const sub=its.reduce((s,i)=>s+(+i.total||0),0);const tx=settings.vat_number?sub*(settings.tax_rate||0)/100:0;setQInvModal({job:j,items:its,quote:q,subtotal:sub,tax:tx,total:sub+tx});}}>🧾 Invoice</button>
                                )}
                                {j&&<button className="btn btn-ghost btn-xs" onClick={()=>{const vp=wsVehicles.find(x=>x.id===j.workshop_vehicle_id);printWorkshopQuote(j,jobItems.filter(i=>i.job_id===j.id),q,settings,{front:vp?.photo_front||"",frontLeft:vp?.photo_front_left||"",frontRight:vp?.photo_front_right||"",left:vp?.photo_left||"",right:vp?.photo_right||"",rear:vp?.photo_rear||"",rearLeft:vp?.photo_rear_left||"",rearRight:vp?.photo_rear_right||"",side:vp?.photo_side||""},false,vehicles,parts);}}>🖨️</button>}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {/* ── Mobile cards ── */}
                <div className="show-mobile" style={{display:"flex",flexDirection:"column",gap:10}}>
                  {sorted.map(q=>{
                    const j=jobs.find(jb=>jb.id===q.job_id);
                    const isExpired=quoteExpiry(q)?.label==="⚠️ Expired";
                    const stColor=QST_COLOR[q.status]||"var(--text3)";
                    const stBg=QST_BG[q.status]||QST_BG.draft;
                    return (
                      <div key={q.id} style={{background:"var(--surface2)",borderRadius:12,border:"1px solid var(--border)",overflow:"hidden"}}>
                        {/* Top bar: ID + status */}
                        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 12px",borderBottom:"1px solid var(--border2)",background:"var(--surface3)"}}>
                          <code style={{fontFamily:"DM Mono,monospace",fontSize:10,color:"var(--text3)"}}>{q.id}</code>
                          <span style={{fontSize:11,fontWeight:700,padding:"3px 9px",borderRadius:99,background:stBg,color:stColor}}>{q.status}</span>
                        </div>
                        {/* Body */}
                        <div style={{padding:"10px 12px",display:"flex",alignItems:"flex-start",gap:10}}>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontWeight:700,fontSize:15,color:"var(--text)",marginBottom:2}}>{q.quote_customer||j?.customer_name||"—"}</div>
                            {(q.quote_phone||j?.customer_phone)&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:6}}>📞 {q.quote_phone||j?.customer_phone}</div>}
                            <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                              <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",background:"rgba(96,165,250,.1)",padding:"2px 7px",borderRadius:6}}>🚗 {q.vehicle_reg||j?.vehicle_reg||"—"}</code>
                              <span style={{fontSize:11,color:"var(--text3)"}}>📅 {q.quote_date}</span>
                              {q.valid_until&&<span style={{fontSize:11,color:isExpired?"var(--red)":"var(--text3)"}}>→ {q.valid_until}{isExpired?" ⚠️":""}</span>}
                            </div>
                          </div>
                          <div style={{textAlign:"right",flexShrink:0}}>
                            <div style={{fontFamily:"Rajdhani,sans-serif",fontSize:20,fontWeight:800,color:"var(--accent)"}}>{fmt(q.total)}</div>
                          </div>
                        </div>
                        {/* Actions */}
                        <div style={{display:"flex",gap:8,padding:"8px 12px 10px",borderTop:"1px solid var(--border2)"}}>
                          {j&&<button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>{setActiveJob(j);setView("job");}}>🔧 Open Job</button>}
                          {j&&q.status==="accepted"&&!invoices.find(i=>i.job_id===q.job_id)&&(
                            <button className="btn btn-primary btn-sm" style={{flex:1}} onClick={()=>{const its=jobItems.filter(i=>i.job_id===q.job_id);const sub=its.reduce((s,i)=>s+(+i.total||0),0);const tx=settings.vat_number?sub*(settings.tax_rate||0)/100:0;setQInvModal({job:j,items:its,quote:q,subtotal:sub,tax:tx,total:sub+tx});}}>🧾 Invoice</button>
                          )}
                          {j&&<button className="btn btn-ghost btn-sm" onClick={()=>{const vp=wsVehicles.find(x=>x.id===j.workshop_vehicle_id);printWorkshopQuote(j,jobItems.filter(i=>i.job_id===j.id),q,settings,{front:vp?.photo_front||"",frontLeft:vp?.photo_front_left||"",frontRight:vp?.photo_front_right||"",left:vp?.photo_left||"",right:vp?.photo_right||"",rear:vp?.photo_rear||"",rearLeft:vp?.photo_rear_left||"",rearRight:vp?.photo_rear_right||"",side:vp?.photo_side||""},false,vehicles,parts);}}>🖨️</button>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>);
            })()
        }
      </>)}

      {/* Convert-quote-to-invoice modal (launched from quotations list) */}
      {qInvModal&&(
        <WorkshopInvoiceModal
          job={qInvModal.job}
          items={qInvModal.quote.selected_item_ids
            ? (()=>{ try{ const ids=new Set(JSON.parse(qInvModal.quote.selected_item_ids)); const f=qInvModal.items.filter(i=>ids.has(i.id)); return f.length>0?f:qInvModal.items; }catch{ return qInvModal.items; } })()
            : qInvModal.items}
          settings={settings}
          prefill={{
            invCust:  qInvModal.quote.quote_customer||"",
            invPhone: qInvModal.quote.quote_phone||"",
            invEmail: qInvModal.quote.quote_email||"",
            dueDate:  qInvModal.quote.valid_until||"",
            notes:    `Converted from Quote ${qInvModal.quote.id}${qInvModal.quote.notes?"\n"+qInvModal.quote.notes:""}`,
            deposit:  (+qInvModal.quote.deposit_paid||0)>0?{amount:+qInvModal.quote.deposit_paid,method:qInvModal.quote.deposit_method,date:qInvModal.quote.deposit_date,ref:qInvModal.quote.deposit_ref}:null,
          }}
          onSave={async(inv)=>{
            await onSaveInvoice(inv);
            await onSaveQuote({...qInvModal.quote, status:"converted"});
            setQInvModal(null);
            setWsTab("invoices");
          }}
          onClose={()=>setQInvModal(null)} t={t}/>
      )}

      {msgCtx&&<WsCustomerMessageModal ctx={msgCtx} wsProfile={wsProfile} onClose={()=>setMsgCtx(null)}/>}
      {voiceOpen&&<WsVoiceMessageModal jobs={jobs} bookings={wsBookings} resolveModel={(mk,md)=>resolveCarModel(vehicles,mk,md)} initialLang={lang==="zh"?"zh":"en"} onDraft={setMsgCtx} onClose={()=>setVoiceOpen(false)}/>}

      {/* ══════════════ BOOKINGS TAB ══════════════ */}
      {wsTab==="wsbookings"&&(()=>{
        const bToken=bookingToken||wsProfile?.booking_token||"";
        const bookingUrl=bToken?`${window.location.origin}${window.location.pathname}?wsbooking=${bToken}`:"";
        const genToken=async()=>{
          try{
            setBookingToken(await ensureBookingToken(wsId));
          }catch{
            alert("❌ Save failed — run this SQL in Supabase first:\n\nALTER TABLE workshop_profiles ADD COLUMN IF NOT EXISTS booking_token text;\n\nThen try again.");
          }
        };
        const statusColor=(s)=>s==="pending"?"rgba(251,191,36,.15)":s==="confirmed"?"rgba(52,211,153,.15)":"rgba(100,116,139,.15)";
        const statusTextColor=(s)=>s==="pending"?"var(--yellow)":s==="confirmed"?"var(--green)":"var(--text3)";
        const statusLabel=(s)=>s==="pending"?"⏳ Pending":s==="confirmed"?"✅ Confirmed":s==="cancelled"?"❌ Cancelled":s;

        const activeBookings = wsBookings.filter(b=>b.status!=="deleted");

        const ymd=(d)=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
        const todayStr=ymd(new Date());
        const bookingsOnDate=(ds)=>activeBookings.filter(b=>b.preferred_date===ds);
        const holidayOnDate=(ds)=>bkHolidays.find(h=>h.date===ds);
        const closureOnDate=(ds)=>bkClosedDates.find(c=>c.date===ds);
        const openBkMsg=(b,defaultTpl)=>setMsgCtx({name:b.customer_name,phone:b.customer_phone,reg:b.vehicle_reg,make:b.vehicle_make,model:resolveCarModel(vehicles,b.vehicle_make,b.vehicle_model),year:b.vehicle_year||"",date:b.preferred_date||"",defaultTpl});
        const renderBookingCard=(b)=>(
          <div key={b.id} className="card" style={{marginBottom:12,padding:14}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:8}}>
              <div>
                <div style={{fontWeight:700,fontSize:15}}>{b.customer_name}</div>
                <div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{b.customer_phone}{b.customer_email?` · ${b.customer_email}`:""}</div>
              </div>
              <span className="badge" style={{background:statusColor(b.status),color:statusTextColor(b.status),fontSize:11,flexShrink:0,fontWeight:600}}>
                {statusLabel(b.status)}
              </span>
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:8,fontSize:12}}>
              <span style={{fontFamily:"DM Mono,monospace",fontWeight:700,color:"var(--accent)"}}>{b.vehicle_reg}</span>
              {(b.vehicle_make||b.vehicle_model)&&<span style={{color:"var(--text2)"}}>{[b.vehicle_make,b.vehicle_model].filter(Boolean).join(" ")}</span>}
              {b.preferred_date&&<span style={{color:"var(--blue)"}}>📅 {b.preferred_date}</span>}
              <span style={{color:"var(--text3)",marginLeft:"auto"}}>{b.created_at?.slice(0,10)}</span>
            </div>
            {b.complaint&&<div style={{fontSize:13,color:"var(--text2)",padding:"8px 10px",background:"var(--surface2)",borderRadius:8,marginBottom:8}}>🔧 {b.complaint}</div>}
            {[b.photo_1,b.photo_2,b.photo_3].filter(Boolean).length>0&&(
              <div style={{display:"flex",gap:6,marginBottom:8}}>
                {[b.photo_1,b.photo_2,b.photo_3].filter(Boolean).map((url,i)=>(
                  <a key={i} href={url} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>
                    <img src={url} alt={`photo ${i+1}`} style={{width:60,height:60,objectFit:"cover",borderRadius:6,border:"1px solid var(--border)",cursor:"zoom-in"}}
                      onError={e=>{e.target.style.display="none";}}/>
                  </a>
                ))}
              </div>
            )}
            {b.status==="pending"&&(
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                <button className="btn btn-success btn-sm" onClick={()=>confirmBooking(b)}>
                  ✅ Confirm{!b.workshop_vehicle_id?" & Add to System":""}
                </button>
                <button className="btn btn-ghost btn-sm" style={{color:"var(--red)"}}
                  onClick={()=>{ setBkCancelModal({booking:b}); setBkCancelReason(""); }}>❌ Cancel</button>
                {b.customer_phone&&(
                  <a href={bkWaLink(b,"received")} target="_blank" rel="noreferrer"
                    className="btn btn-ghost btn-sm" style={{color:"#25D366",textDecoration:"none"}}>📱 WhatsApp</a>
                )}
                <button className="btn btn-ghost btn-sm" onClick={()=>openBkMsg(b,"confirm")}>✉ Message</button>
              </div>
            )}
            {b.status==="confirmed"&&(
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                <button className="btn btn-ghost btn-sm" style={{color:"var(--text3)"}}
                  onClick={()=>onPatchWsBooking&&onPatchWsBooking(b.id,{status:"pending"})}>↩ Unconfirm</button>
                {b.customer_phone&&(
                  <a href={bkWaLink(b,"confirm")} target="_blank" rel="noreferrer"
                    className="btn btn-ghost btn-sm" style={{color:"#25D366",textDecoration:"none"}}>📱 Confirm via WhatsApp</a>
                )}
                <button className="btn btn-ghost btn-sm" onClick={()=>openBkMsg(b,"reminder")}>✉ Message</button>
              </div>
            )}
            <button className="btn btn-ghost btn-xs" style={{color:"var(--red)",marginLeft:"auto",display:"block",marginTop:6}}
              onClick={()=>{ setBkDeleteModal({booking:b}); setBkDeleteReason(""); setBkDeleteBy(""); }}>🗑️ Delete</button>
          </div>
        );
        const monthGridDays = (()=>{
          const first = new Date(bkViewMonth.getFullYear(), bkViewMonth.getMonth(), 1);
          const startOffset = (first.getDay()+6)%7;
          const daysInMonth = new Date(bkViewMonth.getFullYear(), bkViewMonth.getMonth()+1, 0).getDate();
          const cells = [];
          for(let i=0;i<startOffset;i++) cells.push(null);
          for(let day=1; day<=daysInMonth; day++) cells.push(new Date(bkViewMonth.getFullYear(), bkViewMonth.getMonth(), day));
          return cells;
        })();

        return(<>
          {/* Toolbar: title + refresh */}
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12,gap:8}}>
            <div style={{fontWeight:700,fontSize:15}}>🗓️ Bookings ({activeBookings.length})</div>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              {bookingsLastAt&&<span style={{fontSize:11,color:"var(--text3)"}}>Updated {bookingsLastAt.toLocaleTimeString()}</span>}
              {!wsLocked&&<button className="btn btn-ghost btn-sm" title="Add a phone/walk-in booking"
                onClick={()=>setManualBk({customer_name:"",customer_phone:"",vehicle_reg:"",vehicle_make:"",vehicle_model:"",preferred_date:"",complaint:""})}>🗓️ + Booking</button>}
              <button className="btn btn-ghost btn-sm" disabled={bookingsRefreshing}
                onClick={async()=>{ if(!onRefreshBookings)return; setBookingsRefreshing(true); await onRefreshBookings(); setBookingsRefreshing(false); setBookingsLastAt(new Date()); }}>
                {bookingsRefreshing?"⏳":"🔄"} Refresh
              </button>
              <button className="btn btn-primary btn-sm" onClick={()=>setWsTab("jobs")}>🔧 Jobs →</button>
            </div>
          </div>

          {/* Booking link card */}
          <div className="card" style={{marginBottom:14,padding:"12px 16px"}}>
            <div style={{fontWeight:700,fontSize:13,marginBottom:4,display:"flex",alignItems:"center",gap:8}}>🔗 Customer Booking Link <HelpIcon topic="booking-link"/></div>
            <div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>
              Share this link with customers so they can book online — they must scan their licence disc (no manual plate entry).
            </div>
            {bToken ? (
              <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                <code style={{fontSize:11,background:"var(--surface2)",padding:"6px 10px",borderRadius:6,flex:1,wordBreak:"break-all",color:"var(--blue)",fontFamily:"DM Mono,monospace"}}>{bookingUrl}</code>
                <button className="btn btn-ghost btn-sm" onClick={()=>navigator.clipboard?.writeText(bookingUrl).then(()=>alert("Link copied!"))}>📋 Copy</button>
                {navigator.share&&(
                  <button className="btn btn-ghost btn-sm" style={{color:"#25D366"}}
                    onClick={()=>navigator.share({title:"Book your car service",text:"Book your vehicle service online — scan your licence disc to get started.",url:bookingUrl}).catch(()=>{})}>
                    📤 Share
                  </button>
                )}
              </div>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={genToken}>🔑 Generate Booking Link</button>
            )}
          </div>

          {/* ── Referral Link (main workshop account only) ── */}
          {wsRole==="main"&&<RefInviteCard wsId={wsId}/>}

          {/* ── Availability Settings ── */}
          <div className="card" style={{marginBottom:14,padding:"12px 16px"}}>
            <button style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",background:"none",border:"none",cursor:"pointer",fontWeight:700,fontSize:13,color:"var(--text)",padding:0}}
              onClick={()=>setBkAvailOpen(v=>!v)}>
              <span>⚙️ Availability Settings</span>
              <span style={{color:"var(--text3)"}}>{bkAvailOpen?"▲":"▼"}</span>
            </button>
            {bkAvailOpen&&(
              <div style={{marginTop:14,display:"flex",flexDirection:"column",gap:16}}>
                {/* Working Days */}
                <div>
                  <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".04em",marginBottom:8}}>Working Days</div>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                    {[["Mon",1],["Tue",2],["Wed",3],["Thu",4],["Fri",5],["Sat",6],["Sun",7]].map(([label,num])=>(
                      <button key={num} className={`btn btn-sm ${bkWorkDays.includes(num)?"btn-primary":"btn-ghost"}`}
                        onClick={()=>setBkWorkDays(d=>d.includes(num)?d.filter(x=>x!==num):[...d,num].sort((a,b)=>a-b))}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Public Holidays */}
                <div>
                  <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".04em",marginBottom:8}}>Public Holidays</div>
                  {bkHolidays.length===0&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:6}}>No holidays added</div>}
                  {bkHolidays.map((h,i)=>(
                    <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0",borderBottom:"1px solid var(--border)",fontSize:13}}>
                      <span style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",width:95,flexShrink:0}}>{h.date}</span>
                      <span style={{flex:1,color:"var(--text2)"}}>{h.name||"—"}</span>
                      <button className="btn btn-ghost btn-xs" style={{color:"var(--red)",flexShrink:0}}
                        onClick={()=>setBkHolidays(p=>p.filter((_,j)=>j!==i))}>×</button>
                    </div>
                  ))}
                  <div style={{display:"flex",gap:6,marginTop:8,flexWrap:"wrap"}}>
                    <input className="inp" type="date" style={{flex:"0 0 140px",fontSize:12,padding:"5px 8px"}} value={bkNewHolDate} onChange={e=>setBkNewHolDate(e.target.value)}/>
                    <input className="inp" type="text" style={{flex:1,minWidth:100,fontSize:12,padding:"5px 8px"}} placeholder="Holiday name" value={bkNewHolName} onChange={e=>setBkNewHolName(e.target.value)}/>
                    <button className="btn btn-ghost btn-sm" style={{flexShrink:0}}
                      onClick={()=>{
                        if(!bkNewHolDate.trim()) return;
                        setBkHolidays(p=>[...p,{date:bkNewHolDate,name:bkNewHolName.trim()||"Public Holiday"}].sort((a,b)=>a.date.localeCompare(b.date)));
                        setBkNewHolDate(""); setBkNewHolName("");
                      }}>+ Add</button>
                  </div>
                </div>

                {/* Emergency Closures */}
                <div>
                  <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".04em",marginBottom:4}}>Emergency Closures</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>Block specific dates — customers see a notice, and you can WhatsApp affected bookings in one tap.</div>
                  {bkClosedDates.length===0&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:6}}>No closures added</div>}
                  {bkClosedDates.map((c,i)=>{
                    const affected=wsBookings.filter(b=>b.preferred_date===c.date&&b.status!=="cancelled"&&b.status!=="deleted"&&b.status!=="job_created");
                    return(
                      <div key={i} style={{padding:"8px 10px",background:"rgba(248,113,113,.06)",border:"1px solid rgba(248,113,113,.2)",borderRadius:8,marginBottom:6}}>
                        <div style={{display:"flex",alignItems:"center",gap:8,fontSize:13}}>
                          <span style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--red)",width:95,flexShrink:0}}>{c.date}</span>
                          <span style={{flex:1,color:"var(--text2)"}}>{c.reason||"—"}</span>
                          <button className="btn btn-ghost btn-xs" style={{color:"var(--red)",flexShrink:0}}
                            onClick={()=>setBkClosedDates(p=>p.filter((_,j)=>j!==i))}>×</button>
                        </div>
                        {affected.length>0&&(
                          <div style={{marginTop:8,fontSize:12,color:"var(--yellow)"}}>
                            ⚠️ {affected.length} booking{affected.length!==1?"s":""} on this date — notify them:
                            <div style={{display:"flex",gap:6,marginTop:6,flexWrap:"wrap"}}>
                              {affected.map(b=>(
                                <a key={b.id} href={bkWaLink(b,"closure",c.reason,c.date)} target="_blank" rel="noreferrer"
                                  style={{fontSize:11,background:"rgba(37,211,102,.15)",color:"#25D366",border:"1px solid rgba(37,211,102,.3)",borderRadius:6,padding:"3px 8px",textDecoration:"none",display:"inline-flex",alignItems:"center",gap:4}}>
                                  📱 {b.customer_name}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div style={{display:"flex",gap:6,marginTop:8,flexWrap:"wrap"}}>
                    <input className="inp" type="date" style={{flex:"0 0 140px",fontSize:12,padding:"5px 8px"}} value={bkNewClDate} onChange={e=>setBkNewClDate(e.target.value)}/>
                    <input className="inp" type="text" style={{flex:1,minWidth:100,fontSize:12,padding:"5px 8px"}} placeholder="Reason (e.g. power outage)" value={bkNewClReason} onChange={e=>setBkNewClReason(e.target.value)}/>
                    <button className="btn btn-ghost btn-sm" style={{flexShrink:0}}
                      onClick={()=>{
                        if(!bkNewClDate.trim()) return;
                        setBkClosedDates(p=>[...p,{date:bkNewClDate,reason:bkNewClReason.trim()||"Closed"}].sort((a,b)=>a.date.localeCompare(b.date)));
                        setBkNewClDate(""); setBkNewClReason("");
                      }}>+ Add</button>
                  </div>
                </div>

                {/* Paper baseline (time-saved dashboard) */}
                <div>
                  <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".04em",marginBottom:8}}>Average Hours on Paper</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>Before switching to this system, how many hours did a job typically take from drop-off to collection using paper/phone tracking? (e.g. 2 hours for same-day work, 48 for a 2-day job)</div>
                  <input className="inp" type="number" min="1" step="0.5" style={{maxWidth:140}}
                    value={bkPaperBaseline} onChange={e=>setBkPaperBaseline(e.target.value)} placeholder="e.g. 2"/>
                </div>

                <button className="btn btn-primary btn-sm" style={{alignSelf:"flex-end"}} onClick={saveAvailability} disabled={bkAvailSaving}>
                  {bkAvailSaving?"⏳ Saving…":"💾 Save Availability"}
                </button>
              </div>
            )}
          </div>

          {/* ── View Switcher ── */}
          <div style={{display:"flex",alignItems:"center",gap:2,background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:9,padding:3,marginBottom:14,width:"fit-content"}}>
            {[["list","List"],["month","Month"],["week","Week"]].map(([k,l])=>(
              <button key={k}
                style={{border:"none",background:bkView===k?"var(--accent)":"none",color:bkView===k?"#fff":"var(--text3)",fontSize:12.5,fontWeight:600,padding:"6px 13px",borderRadius:6,cursor:"pointer",fontFamily:"inherit"}}
                onClick={()=>setBkView(k)}>{l}</button>
            ))}
          </div>

          {bkView!=="list"&&(
            <div style={{display:"flex",gap:14,flexWrap:"wrap",fontSize:11,color:"var(--text3)",marginBottom:10}}>
              <span><span style={{display:"inline-block",width:8,height:8,borderRadius:"50%",background:"var(--yellow)",marginRight:4}}/>Pending</span>
              <span><span style={{display:"inline-block",width:8,height:8,borderRadius:"50%",background:"var(--green)",marginRight:4}}/>Confirmed</span>
              <span><span style={{display:"inline-block",width:8,height:8,borderRadius:"50%",background:"var(--red)",marginRight:4}}/>Closed / holiday</span>
              <span style={{color:"var(--accent)"}}>◻ Today</span>
            </div>
          )}

          {bkView==="month"&&(<>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,flexWrap:"wrap",gap:8}}>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <button className="btn btn-ghost btn-xs" onClick={()=>setBkViewMonth(m=>new Date(m.getFullYear(),m.getMonth()-1,1))}>‹</button>
                <div style={{fontWeight:700,fontSize:14,minWidth:130,textAlign:"center"}}>{bkViewMonth.toLocaleDateString("en-GB",{month:"long",year:"numeric"})}</div>
                <button className="btn btn-ghost btn-xs" onClick={()=>setBkViewMonth(m=>new Date(m.getFullYear(),m.getMonth()+1,1))}>›</button>
              </div>
              <button className="btn btn-ghost btn-xs" style={{color:"var(--accent)"}}
                onClick={()=>{const d=new Date();setBkViewMonth(new Date(d.getFullYear(),d.getMonth(),1));setBkSelDate(ymd(d));}}>Today</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:5,marginBottom:5}}>
              {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(l=>(
                <div key={l} style={{fontSize:10,fontWeight:700,letterSpacing:".04em",textTransform:"uppercase",color:"var(--text3)",textAlign:"center"}}>{l}</div>
              ))}
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:5}}>
              {monthGridDays.map((d,i)=>{
                if(!d) return <div key={"blank"+i}/>;
                const ds=ymd(d);
                const dow=d.getDay()===0?7:d.getDay();
                const isOff=!bkWorkDays.includes(dow);
                const isToday=ds===todayStr;
                const isSel=ds===bkSelDate;
                const dayB=bookingsOnDate(ds);
                const pending=dayB.filter(b=>b.status==="pending").length;
                const confirmed=dayB.filter(b=>b.status==="confirmed").length;
                const hol=holidayOnDate(ds);
                const clo=closureOnDate(ds);
                return (
                  <div key={ds} onClick={()=>setBkSelDate(ds)}
                    style={{minHeight:64,padding:"5px 6px",borderRadius:8,cursor:"pointer",
                      background:isSel?"var(--surface3)":"var(--surface2)",
                      border:`1px solid ${isToday?"var(--accent)":"var(--border)"}`,
                      opacity:isOff?0.5:1}}>
                    <div style={{fontSize:12,fontWeight:700,color:isToday?"var(--accent)":"var(--text2)"}}>{d.getDate()}</div>
                    {(pending>0||confirmed>0)&&(
                      <div style={{display:"flex",gap:3,marginTop:5,flexWrap:"wrap"}}>
                        {pending>0&&<span style={{fontSize:9,fontWeight:700,borderRadius:5,padding:"1px 5px",background:"rgba(251,191,36,.15)",color:"var(--yellow)"}}>{pending}</span>}
                        {confirmed>0&&<span style={{fontSize:9,fontWeight:700,borderRadius:5,padding:"1px 5px",background:"rgba(52,211,153,.15)",color:"var(--green)"}}>{confirmed}</span>}
                      </div>
                    )}
                    {(hol||clo)&&<div style={{fontSize:8.5,color:"var(--red)",fontWeight:600,marginTop:4,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>⚠ {clo?clo.reason:hol.name}</div>}
                  </div>
                );
              })}
            </div>

            <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",margin:"18px 0 8px"}}>
              <div style={{fontWeight:700,fontSize:13,color:"var(--text2)"}}>Agenda — {new Date(bkSelDate+"T00:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"2-digit",month:"short"})}</div>
              <div style={{fontSize:11,color:"var(--text3)"}}>{bookingsOnDate(bkSelDate).length} booking{bookingsOnDate(bkSelDate).length!==1?"s":""}</div>
            </div>
            {closureOnDate(bkSelDate)&&(
              <div style={{fontSize:12,color:"var(--red)",padding:"8px 10px",background:"rgba(248,113,113,.08)",border:"1px solid rgba(248,113,113,.2)",borderRadius:8,marginBottom:8}}>
                ⚠ Closed — {closureOnDate(bkSelDate).reason}
              </div>
            )}
            {holidayOnDate(bkSelDate)&&(
              <div style={{fontSize:12,color:"var(--red)",padding:"8px 10px",background:"rgba(248,113,113,.08)",border:"1px solid rgba(248,113,113,.2)",borderRadius:8,marginBottom:8}}>
                ⚠ Public Holiday — {holidayOnDate(bkSelDate).name}
              </div>
            )}
            {bookingsOnDate(bkSelDate).length===0
              ? <div className="card" style={{textAlign:"center",padding:24,color:"var(--text3)",fontSize:13}}>No bookings this day</div>
              : bookingsOnDate(bkSelDate).map(renderBookingCard)}
          </>)}

          {bkView==="week"&&(<>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,flexWrap:"wrap",gap:8}}>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <button className="btn btn-ghost btn-xs" onClick={()=>setBkViewWeekStart(w=>{const d=new Date(w);d.setDate(d.getDate()-7);return d;})}>‹</button>
                <div style={{fontWeight:700,fontSize:14}}>
                  {bkViewWeekStart.toLocaleDateString("en-GB",{day:"2-digit",month:"short"})} – {(()=>{const e=new Date(bkViewWeekStart);e.setDate(e.getDate()+6);return e.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"});})()}
                </div>
                <button className="btn btn-ghost btn-xs" onClick={()=>setBkViewWeekStart(w=>{const d=new Date(w);d.setDate(d.getDate()+7);return d;})}>›</button>
              </div>
              <button className="btn btn-ghost btn-xs" style={{color:"var(--accent)"}}
                onClick={()=>{const d=new Date();const dow=(d.getDay()+6)%7;d.setDate(d.getDate()-dow);setBkViewWeekStart(d);}}>This Week</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,minmax(100px,1fr))",gap:6,overflowX:"auto"}}>
              {Array.from({length:7}).map((_,i)=>{
                const d=new Date(bkViewWeekStart); d.setDate(d.getDate()+i);
                const ds=ymd(d);
                const dow=i+1;
                const isOff=!bkWorkDays.includes(dow);
                const isToday=ds===todayStr;
                const dayB=bookingsOnDate(ds);
                const clo=closureOnDate(ds); const hol=holidayOnDate(ds);
                return (
                  <div key={ds} style={{background:"var(--surface2)",border:`1px solid ${isToday?"var(--accent)":"var(--border)"}`,borderRadius:8,padding:8,opacity:isOff?0.55:1}}>
                    <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase"}}>{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][i]}</div>
                    <div style={{fontSize:14,fontWeight:700,color:isToday?"var(--accent)":"var(--text)",marginBottom:6}}>{d.getDate()}</div>
                    {(clo||hol)&&<div style={{fontSize:9.5,color:"var(--red)",fontWeight:600,marginBottom:4}}>⚠ {clo?clo.reason:hol.name}</div>}
                    {dayB.length===0
                      ? <div style={{fontSize:10,color:"var(--text3)"}}>—</div>
                      : dayB.map(b=>(
                          <div key={b.id} onClick={()=>{setBkView("month");setBkViewMonth(new Date(d.getFullYear(),d.getMonth(),1));setBkSelDate(ds);}}
                            style={{borderLeft:`3px solid ${b.status==="confirmed"?"var(--green)":"var(--yellow)"}`,background:"var(--surface3)",borderRadius:5,padding:"4px 6px",marginBottom:5,cursor:"pointer"}}>
                            <div style={{fontSize:10.5,fontWeight:700,color:"var(--text)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{b.customer_name}</div>
                            <div style={{fontSize:9.5,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{b.vehicle_reg}</div>
                          </div>
                        ))}
                  </div>
                );
              })}
            </div>
          </>)}

          {bkView==="list"&&(<>
          {activeBookings.length===0&&(
            <div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>
              <div style={{marginBottom:12}}>No bookings yet — share the link above with customers</div>
              <button className="btn btn-primary" onClick={()=>setWsTab("jobs")}>🔧 Go to Jobs →</button>
            </div>
          )}
          {activeBookings.map(renderBookingCard)}
          </>)}

          {/* ── Deleted bookings section ── */}
          {(()=>{
            const now=new Date();
            const cutoff=bkDeletedPeriod==="today"?new Date(now.getFullYear(),now.getMonth(),now.getDate())
              :bkDeletedPeriod==="week"?new Date(now-7*864e5)
              :bkDeletedPeriod==="month"?new Date(now-30*864e5)
              :null;
            const deleted=wsBookings.filter(b=>b.status==="deleted"&&(!cutoff||new Date(b.deleted_at||b.created_at)>=cutoff));
            return(<>
              <div style={{marginTop:18,display:"flex",alignItems:"center",gap:10}}>
                <button className={`btn btn-ghost btn-sm ${bkShowDeleted?"":"opacity-60"}`}
                  style={{color:"var(--text3)"}}
                  onClick={()=>setBkShowDeleted(v=>!v)}>
                  {bkShowDeleted?"▲":"▼"} {bkShowDeleted?"Hide":"Show"} Deleted ({deleted.length})
                </button>
                {bkShowDeleted&&(
                  <div style={{display:"flex",gap:4}}>
                    {[["today","Today"],["week","7 Days"],["month","30 Days"],["all","All"]].map(([k,l])=>(
                      <button key={k} className={`btn btn-xs ${bkDeletedPeriod===k?"btn-primary":"btn-ghost"}`}
                        onClick={()=>setBkDeletedPeriod(k)}>{l}</button>
                    ))}
                  </div>
                )}
              </div>
              {bkShowDeleted&&deleted.length===0&&(
                <div style={{textAlign:"center",padding:"20px 0",color:"var(--text3)",fontSize:13}}>No deleted bookings in this period</div>
              )}
              {bkShowDeleted&&deleted.map(b=>(
                <div key={b.id} className="card" style={{marginTop:8,padding:12,opacity:0.65,borderColor:"rgba(248,113,113,.2)"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:6}}>
                    <div>
                      <span style={{fontFamily:"DM Mono,monospace",fontWeight:700,color:"var(--accent)",fontSize:13}}>{b.vehicle_reg}</span>
                      <span style={{fontSize:12,color:"var(--text2)",marginLeft:8}}>{b.customer_name}</span>
                      <span style={{fontSize:11,color:"var(--text3)",marginLeft:6}}>{b.customer_phone}</span>
                    </div>
                    <span className="badge" style={{background:"rgba(248,113,113,.12)",color:"var(--red)",fontSize:10}}>🗑️ Deleted</span>
                  </div>
                  {b.complaint&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:6}}>🔧 {b.complaint}</div>}
                  <div style={{fontSize:11,color:"var(--text3)",borderTop:"1px solid var(--border)",paddingTop:6,display:"flex",flexWrap:"wrap",gap:10}}>
                    <span>🗑️ By: <strong style={{color:"var(--text2)"}}>{b.deleted_by||"—"}</strong></span>
                    <span>📅 {b.deleted_at?new Date(b.deleted_at).toLocaleString():"—"}</span>
                    {b.preferred_date&&<span>🗓️ Was booked for: {b.preferred_date}</span>}
                    <span>📋 Reason: <em style={{color:"var(--text2)"}}>{b.deleted_reason||"—"}</em></span>
                  </div>
                </div>
              ))}
            </>);
          })()}
        </>);
      })()}

      {/* ══════════════ INVOICES TAB ══════════════ */}
      {wsTab==="invoices"&&(<>
        <div style={{marginBottom:12,display:"flex",gap:16,flexWrap:"wrap"}}>
          {[[t.wsiTotalInvoiced,totalInvoiced,"var(--accent)"],[t.wsiTotalPaid,totalPaid,"var(--green)"],[t.outstanding,totalOutstanding,"var(--red)"]].map(([l,v,c])=>(
            <div key={l} className="card" style={{padding:"10px 16px",minWidth:150}}>
              <div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>{l}</div>
              <div style={{fontWeight:700,fontSize:17,fontFamily:"Rajdhani,sans-serif",color:c}}>{fmt(v)}</div>
            </div>
          ))}
        </div>
        {invoices.length===0
          ? <div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{t.wsiNoInvoices}</div>
          : (()=>{
              const sorted=[...invoices].sort((a,b)=>new Date(b.invoice_date)-new Date(a.invoice_date));
              return (<>
                {/* Desktop table */}
                <div className="hide-mobile" style={{background:"var(--surface2)",borderRadius:12,overflow:"auto",border:"1px solid var(--border)"}}>
                  <table className="tbl" style={{width:"100%",minWidth:750}}>
                    <thead><tr><th>{t.invoiceNo}</th><th>{t.customer}</th><th>{t.wsiVehicle}</th><th>{t.date}</th><th style={{textAlign:"right"}}>{t.total}</th><th style={{textAlign:"right"}}>{t.paid}</th><th style={{textAlign:"right"}}>{t.wsiBalance}</th><th>{t.status}</th><th></th></tr></thead>
                    <tbody>
                      {sorted.map(inv=>{
                        const j=jobs.find(jb=>jb.id===inv.job_id);
                        const paid=+inv.paid_amount||0;
                        const bal=(+inv.total||0)-paid;
                        const sc=inv.status==="paid"?"var(--green)":inv.status==="partial"?"var(--yellow)":"var(--red)";
                        const sb=inv.status==="paid"?"rgba(52,211,153,.12)":inv.status==="partial"?"rgba(251,191,36,.12)":"rgba(248,113,113,.12)";
                        return (
                          <tr key={inv.id}>
                            <td><code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{inv.id}</code></td>
                            <td><div style={{fontWeight:600}}>{inv.invoice_customer||j?.customer_name||"—"}</div><div style={{fontSize:11,color:"var(--text3)"}}>{inv.inv_phone||j?.customer_phone}</div></td>
                            <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{inv.vehicle_reg||j?.vehicle_reg||"—"}</code></td>
                            <td style={{fontSize:12}}>{inv.invoice_date}</td>
                            <td style={{textAlign:"right",fontWeight:700,fontFamily:"Rajdhani,sans-serif"}}>{fmt(inv.total)}</td>
                            <td style={{textAlign:"right",color:"var(--green)",fontFamily:"Rajdhani,sans-serif"}}>{paid>0?fmt(paid):"—"}</td>
                            <td style={{textAlign:"right",color:bal>0?"var(--red)":"var(--green)",fontFamily:"Rajdhani,sans-serif",fontWeight:700}}>{fmt(bal)}</td>
                            <td><span className="badge" style={{background:sb,color:sc,fontSize:11}}>{inv.status==="paid"?"✅ "+t.paid:inv.status==="partial"?"💛 "+t.partial:"⏳ "+t.unpaid}</span></td>
                            <td><div style={{display:"flex",gap:4}}>
                              {j&&<button className="btn btn-ghost btn-xs" onClick={()=>{setActiveJob(j);setView("job");}}>{t.stOpen}</button>}
                              {j&&<button className="btn btn-ghost btn-xs" onClick={()=>{const vp=wsVehicles.find(x=>x.id===j.workshop_vehicle_id);printWorkshopInvoice(j,jobItems.filter(i=>i.job_id===j.id),inv,settings,{front:vp?.photo_front||"",frontLeft:vp?.photo_front_left||"",frontRight:vp?.photo_front_right||"",left:vp?.photo_left||"",right:vp?.photo_right||"",rear:vp?.photo_rear||"",rearLeft:vp?.photo_rear_left||"",rearRight:vp?.photo_rear_right||"",side:vp?.photo_side||""},vehicles);}}>🖨️</button>}
                            </div></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {/* Mobile cards */}
                <div className="show-mobile" style={{display:"flex",flexDirection:"column",gap:10}}>
                  {sorted.map(inv=>{
                    const j=jobs.find(jb=>jb.id===inv.job_id);
                    const paid=+inv.paid_amount||0;
                    const bal=(+inv.total||0)-paid;
                    const sc=inv.status==="paid"?"var(--green)":inv.status==="partial"?"var(--yellow)":"var(--red)";
                    const sb=inv.status==="paid"?"rgba(52,211,153,.12)":inv.status==="partial"?"rgba(251,191,36,.12)":"rgba(248,113,113,.12)";
                    const statusLabel=inv.status==="paid"?"✅ "+t.paid:inv.status==="partial"?"💛 "+t.partial:"⏳ "+t.unpaid;
                    return (
                      <div key={inv.id} style={{background:"var(--surface2)",borderRadius:12,border:"1px solid var(--border)",overflow:"hidden"}}>
                        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 12px",background:"var(--surface3)",borderBottom:"1px solid var(--border2)"}}>
                          <code style={{fontFamily:"DM Mono,monospace",fontSize:10,color:"var(--text3)"}}>{inv.id}</code>
                          <span style={{fontSize:11,fontWeight:700,padding:"3px 9px",borderRadius:99,background:sb,color:sc}}>{statusLabel}</span>
                        </div>
                        <div style={{padding:"10px 12px"}}>
                          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
                            <div>
                              <div style={{fontWeight:700,fontSize:15,color:"var(--text)"}}>{inv.invoice_customer||j?.customer_name||"—"}</div>
                              {(inv.inv_phone||j?.customer_phone)&&<div style={{fontSize:12,color:"var(--text3)"}}>📞 {inv.inv_phone||j?.customer_phone}</div>}
                            </div>
                            <div style={{textAlign:"right",flexShrink:0,marginLeft:8}}>
                              <div style={{fontFamily:"Rajdhani,sans-serif",fontSize:20,fontWeight:800,color:"var(--accent)"}}>{fmt(inv.total)}</div>
                              <div style={{fontSize:11,color:"var(--text3)"}}>{inv.invoice_date}</div>
                            </div>
                          </div>
                          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                            <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",background:"rgba(96,165,250,.1)",padding:"2px 7px",borderRadius:6}}>🚗 {inv.vehicle_reg||j?.vehicle_reg||"—"}</code>
                            {paid>0&&<span style={{fontSize:12,color:"var(--green)",fontFamily:"Rajdhani,sans-serif",fontWeight:700}}>✓ {fmt(paid)}</span>}
                            {bal>0&&<span style={{fontSize:12,color:"var(--red)",fontFamily:"Rajdhani,sans-serif",fontWeight:700}}>Balance {fmt(bal)}</span>}
                          </div>
                        </div>
                        <div style={{display:"flex",gap:8,padding:"8px 12px 10px",borderTop:"1px solid var(--border2)"}}>
                          {j&&<button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>{setActiveJob(j);setView("job");}}>🔧 {t.stOpen}</button>}
                          {j&&<button className="btn btn-ghost btn-sm" onClick={()=>{const vp=wsVehicles.find(x=>x.id===j.workshop_vehicle_id);printWorkshopInvoice(j,jobItems.filter(i=>i.job_id===j.id),inv,settings,{front:vp?.photo_front||"",frontLeft:vp?.photo_front_left||"",frontRight:vp?.photo_front_right||"",left:vp?.photo_left||"",right:vp?.photo_right||"",rear:vp?.photo_rear||"",rearLeft:vp?.photo_rear_left||"",rearRight:vp?.photo_rear_right||"",side:vp?.photo_side||""},vehicles);}}>🖨️</button>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>);
            })()
        }
      </>)}

      {/* ══════════════ PAYMENTS TAB ══════════════ */}
      {wsTab==="payments"&&(()=>{
        const paid=invoices.filter(i=>(+i.paid_amount||0)>0).sort((a,b)=>new Date(b.payment_date||b.invoice_date)-new Date(a.payment_date||a.invoice_date));
        return (<>
          <div style={{marginBottom:12,display:"flex",gap:16,flexWrap:"wrap"}}>
            {[[t.wsiPaymentsReceived,paid.length+" "+t.wsiTransactions,"var(--blue)"],[t.wsiTotalCollected,fmt(paid.reduce((s,i)=>s+(+i.paid_amount||0),0)),"var(--green)"]].map(([l,v,c])=>(
              <div key={l} className="card" style={{padding:"10px 16px",minWidth:150}}>
                <div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>{l}</div>
                <div style={{fontWeight:700,fontSize:16,fontFamily:"Rajdhani,sans-serif",color:c}}>{v}</div>
              </div>
            ))}
          </div>
          {paid.length===0
            ? <div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>{t.wsiNoPayments}</div>
            : (<>
                {/* Desktop table */}
                <div className="hide-mobile" style={{background:"var(--surface2)",borderRadius:12,overflow:"auto",border:"1px solid var(--border)"}}>
                  <table className="tbl" style={{width:"100%",minWidth:700}}>
                    <thead><tr><th>{t.invoice}</th><th>{t.customer}</th><th>{t.wsiVehicle}</th><th>{t.wsiPayDate}</th><th>{t.paymentMethod}</th><th>{t.wsiReference}</th><th style={{textAlign:"right"}}>{t.wsiInvTotal}</th><th style={{textAlign:"right"}}>{t.paid}</th><th>{t.status}</th></tr></thead>
                    <tbody>
                      {paid.map(inv=>{
                        const j=jobs.find(jb=>jb.id===inv.job_id);
                        const sc=inv.status==="paid"?"var(--green)":"var(--yellow)";
                        const sb=inv.status==="paid"?"rgba(52,211,153,.12)":"rgba(251,191,36,.12)";
                        return (
                          <tr key={inv.id}>
                            <td><code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{inv.id}</code></td>
                            <td style={{fontWeight:600}}>{inv.invoice_customer||j?.customer_name||"—"}</td>
                            <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{inv.vehicle_reg||j?.vehicle_reg||"—"}</code></td>
                            <td style={{fontSize:12}}>{inv.payment_date||"—"}</td>
                            <td><span className="badge" style={{background:"var(--surface2)",color:"var(--text2)",fontSize:11}}>{inv.payment_method||"—"}</span></td>
                            <td style={{fontSize:12,fontFamily:"DM Mono,monospace",color:"var(--text3)"}}>{inv.payment_ref||"—"}</td>
                            <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif"}}>{fmt(inv.total)}</td>
                            <td style={{textAlign:"right",fontWeight:700,color:"var(--green)",fontFamily:"Rajdhani,sans-serif"}}>{fmt(inv.paid_amount)}</td>
                            <td><span className="badge" style={{background:sb,color:sc,fontSize:11}}>{inv.status==="paid"?"✅ "+t.paid:"💛 "+t.partial}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {/* Mobile cards */}
                <div className="show-mobile" style={{display:"flex",flexDirection:"column",gap:10}}>
                  {paid.map(inv=>{
                    const j=jobs.find(jb=>jb.id===inv.job_id);
                    const sc=inv.status==="paid"?"var(--green)":"var(--yellow)";
                    const sb=inv.status==="paid"?"rgba(52,211,153,.12)":"rgba(251,191,36,.12)";
                    return (
                      <div key={inv.id} style={{background:"var(--surface2)",borderRadius:12,border:"1px solid var(--border)",overflow:"hidden"}}>
                        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 12px",background:"var(--surface3)",borderBottom:"1px solid var(--border2)"}}>
                          <code style={{fontFamily:"DM Mono,monospace",fontSize:10,color:"var(--text3)"}}>{inv.id}</code>
                          <span style={{fontSize:11,fontWeight:700,padding:"3px 9px",borderRadius:99,background:sb,color:sc}}>{inv.status==="paid"?"✅ "+t.paid:"💛 "+t.partial}</span>
                        </div>
                        <div style={{padding:"10px 12px"}}>
                          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                            <div style={{fontWeight:700,fontSize:15,color:"var(--text)"}}>{inv.invoice_customer||j?.customer_name||"—"}</div>
                            <div style={{textAlign:"right",flexShrink:0,marginLeft:8}}>
                              <div style={{fontFamily:"Rajdhani,sans-serif",fontSize:20,fontWeight:800,color:"var(--green)"}}>{fmt(inv.paid_amount)}</div>
                              <div style={{fontSize:10,color:"var(--text3)"}}>of {fmt(inv.total)}</div>
                            </div>
                          </div>
                          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                            <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",background:"rgba(96,165,250,.1)",padding:"2px 7px",borderRadius:6}}>🚗 {inv.vehicle_reg||j?.vehicle_reg||"—"}</code>
                            {inv.payment_date&&<span style={{fontSize:12,color:"var(--text3)"}}>📅 {inv.payment_date}</span>}
                            {inv.payment_method&&<span style={{fontSize:11,fontWeight:600,padding:"2px 7px",borderRadius:6,background:"var(--surface3)",color:"var(--text2)"}}>{inv.payment_method}</span>}
                            {inv.payment_ref&&<span style={{fontSize:11,fontFamily:"DM Mono,monospace",color:"var(--text3)"}}>#{inv.payment_ref}</span>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>)
          }
        </>);
      })()}

      {/* ══════════════ WS STOCK TAB ══════════════ */}
      {wsTab==="wsstock"&&(
        <WsStockPage wsStock={wsStock} settings={settings}
          onSave={onSaveWsStock} onDelete={onDeleteWsStock} onAdjust={onAdjustWsStock} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ WS SERVICES TAB ══════════════ */}
      {wsTab==="wsservices"&&(
        <WsServicesPage wsServices={wsServices} wsStock={wsStock} wsId={wsId} settings={settings}
          onSave={onSaveWsService} onDelete={onDeleteWsService} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ WS PURCHASE ORDERS TAB ══════════════ */}
      {wsTab==="wssuporders"&&(
        <WsPurchaseOrdersPage
          purchaseOrders={wsPurchaseOrders} poItems={wsPoItems}
          wsSuppliers={wsSuppliers} wsStock={wsStock} settings={settings}
          wsSupplierQuotes={wsSupplierQuotes} wsSqReplies={wsSqReplies}
          wsSupplierRequests={wsSupplierRequests}
          initialViewPoId={pendingViewPoId}
          onClearInitialView={()=>setPendingViewPoId(null)}
          onSave={onSaveWsPurchaseOrder} onDelete={onDeleteWsPurchaseOrder}
          onReceive={onReceiveWsPurchaseOrder} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ WS SUPPLIER PRICE BOOK TAB ══════════════ */}
      {wsTab==="wspricebook"&&(
        <SupplierPriceBookPage wsId={wsId} wsSuppliers={wsSuppliers}
          onOpenJob={(id)=>{ const j=jobs.find(x=>String(x.id)===String(id)); if(j){ setActiveJob(j); setView("job"); } }}/>
      )}

      {/* ══════════════ WS SUPPLIERS TAB ══════════════ */}
      {wsTab==="wssuppliers"&&(
        <WsSuppliersPage wsSuppliers={wsSuppliers} wsSupplierRequests={wsSupplierRequests} wsSupplierQuotes={wsSupplierQuotes}
          onSave={onSaveWsSupplier} onDelete={onDeleteWsSupplier} onImport={onImportWsSuppliers} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ WS SUPPLIER INVOICES TAB ══════════════ */}
      {wsTab==="wssupinv"&&(
        <WsSupplierInvoicesPage
          invoices={wsSupplierInvoices}
          invItems={wsSupplierInvItems}
          payments={wsSupplierPayments}
          returns={wsSupplierReturns}
          wsSuppliers={wsSuppliers}
          wsStock={wsStock}
          settings={settings}
          onSaveInvoice={onSaveWsSupplierInvoice}
          onDeleteInvoice={onDeleteWsSupplierInvoice}
          onSavePayment={onSaveWsSupplierPayment}
          onDeletePayment={onDeleteWsSupplierPayment}
          onSaveReturn={onSaveWsSupplierReturn} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ WS TRANSFER TAB ══════════════ */}
      {wsTab==="wstransfer"&&(
        <WsTransferPage parts={parts} wsStock={wsStock} settings={settings}
          onSave={onSaveWsTransfer} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ SPARE SHOP TAB ══════════════ */}
      {(()=>{
        const linkedBranchId=wsProfile?.linked_branch_id;
        const linkedBranch=branches.find(b=>b.id===linkedBranchId);
        const mainBranchId=branches.find(b=>b.is_main)?.id||null;
        return (
          <div style={{display:wsTab==="spareshop"?"":"none"}}>
            {!linkedBranchId
              ? <div style={{textAlign:"center",padding:40,color:"var(--text3)"}}>
                  <div style={{fontSize:32,marginBottom:12}}>🏪</div>
                  <div style={{fontWeight:600,marginBottom:6}}>No spare shop linked</div>
                  <div style={{fontSize:13}}>Go to Workshop Settings → Linked Spare Parts Shop to connect a branch.</div>
                </div>
              : <WsSpareShopTab key={spareShopFilter.make?`${spareShopFilter.make}|${spareShopFilter.code||spareShopFilter.model}|${spareShopFilter.nonce}`:"__browse__"} linkedBranch={linkedBranch} linkedBranchId={linkedBranchId} mainBranchId={mainBranchId} settings={settings} onPlaceShopOrder={wsLocked?null:onPlaceShopOrder} wsProfile={wsProfile} subActive={subActive} vehicles={vehicles} partFitments={partFitments} initialMake={spareShopFilter.make} initialModel={spareShopFilter.model} initialCode={spareShopFilter.code||""} initialVin={spareShopFilter.vin||""} initialEngineNo={spareShopFilter.engineNo||""} initialReg={spareShopFilter.reg||""} initialJobId={spareShopFilter.jobId||""} initialJobLabel={spareShopFilter.jobLabel||""} initialJobCustomer={spareShopFilter.jobCustomer||""} ads={ads} userCtx={userCtx} wsLocked={wsLocked} onClearJobFilter={onGoToSpareShopTab} onFitmentsRemoved={onFitmentsRemoved} onEditPart={onEditPart} onDeletePart={onDeletePart} onAddPart={onAddPart}/>
            }
          </div>
        );
      })()}

      {/* ══════════════ WS DOCUMENTS TAB ══════════════ */}
      {wsTab==="wsmatch"&&<WsScrapyardMatchPage wsId={wsId} wsProfile={wsProfile} jobs={jobs} wsVehicles={wsVehicles} initialJobId={scrapMatchJobId} onInitialJobConsumed={onScrapMatchConsumed} onOpenJob={onOpenJobFromMatch} resolveModel={(mk,md)=>resolveCarModel(vehicles,mk,md)}/>}

      {wsTab==="wsmechpay"&&<WsMechanicPayPage wsId={wsId} wsProfile={wsProfile} wsLocked={wsLocked}/>}

      {(wsTab==="wscarforsale"||wsTab==="wscarsold"||wsTab==="wscarcancelled")&&(
        <WsCarSalesPage key={wsTab} kind={wsTab==="wscarforsale"?"forsale":wsTab==="wscarsold"?"sold":"cancelled"} jobs={jobs} onOpenJob={(j)=>{setJobDetailTab("menu");setActiveJob(j);setView("job");}}/>
      )}

      {wsTab==="wsdocs"&&(
        <WsDocumentsPage docs={wsDocs} settings={settings}
          onSave={onSaveWsDoc} onDelete={onDeleteWsDoc} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ SERVICE REMINDERS TAB ══════════════ */}
      {wsTab==="wsreminders"&&(
        <WsServiceRemindersPage wsId={wsId} wsProfile={wsProfile} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ LICENCE RENEWALS TAB ══════════════ */}
      {wsTab==="wslicencerenewal"&&(
        <WsLicenceRenewalsPage
          renewals={wsLicenceRenewals} settings={settings} wsId={wsId}
          onSave={onSaveWsLicenceRenewal}
          onUpdate={onUpdateWsLicenceRenewal} wsLocked={wsLocked}/>
      )}

      {/* ══════════════ STATEMENT TAB ══════════════ */}
      {wsTab==="statement"&&(()=>{
        const sc=stmtCust?wsCustomers.find(c=>c.id===stmtCust):null;
        const scJobs=sc?jobs.filter(j=>j.workshop_customer_id===sc.id||j.customer_name===sc.name):[];
        const scJobIds=scJobs.map(j=>j.id);
        const scInvoices=invoices.filter(i=>scJobIds.includes(i.job_id));
        const scQuotes=quotes.filter(q=>scJobIds.includes(q.job_id));
        const scVehicles=wsVehicles.filter(v=>v.workshop_customer_id===sc?.id);
        const totalBilled=scInvoices.reduce((s,i)=>s+(+i.total||0),0);
        const totalPaidC=scInvoices.reduce((s,i)=>s+(+i.paid_amount||0),0);
        const outstanding=totalBilled-totalPaidC;
        return (<>
          <div style={{marginBottom:14,maxWidth:380}}>
            <label style={{fontSize:12,color:"var(--text3)",display:"block",marginBottom:6}}>Select Customer</label>
            <select className="inp" value={stmtCust} onChange={e=>setStmtCust(e.target.value)}>
              <option value="">— Choose a customer —</option>
              {wsCustomers.map(c=><option key={c.id} value={c.id}>{c.name}{c.phone?` · ${c.phone}`:""}</option>)}
            </select>
          </div>
          {sc&&(<>
            {/* Customer info */}
            <div className="card" style={{padding:14,marginBottom:14,borderLeft:"3px solid var(--accent)"}}>
              <div style={{display:"flex",justifyContent:"space-between",flexWrap:"wrap",gap:10}}>
                <div>
                  <div style={{fontWeight:700,fontSize:16}}>👤 {sc.name}</div>
                  {sc.phone&&<div style={{fontSize:13,color:"var(--text3)"}}>{sc.phone}</div>}
                  {sc.email&&<div style={{fontSize:13,color:"var(--text3)"}}>{sc.email}</div>}
                </div>
                <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
                  {[["Jobs",scJobs.length,"var(--blue)"],["Vehicles",scVehicles.length,"var(--text2)"],["Quotes",scQuotes.length,"var(--blue)"],["Invoices",scInvoices.length,"var(--accent)"]].map(([l,v,c])=>(
                    <div key={l} style={{textAlign:"center",padding:"8px 14px",background:"var(--surface2)",borderRadius:8}}>
                      <div style={{fontSize:18,fontWeight:700,color:c}}>{v}</div>
                      <div style={{fontSize:11,color:"var(--text3)"}}>{l}</div>
                    </div>
                  ))}
                </div>
              </div>
              {scVehicles.length>0&&(
                <div style={{marginTop:10,display:"flex",gap:6,flexWrap:"wrap"}}>
                  {scVehicles.map(v=>(
                    <span key={v.id} className="badge" style={{background:"var(--surface2)",fontFamily:"DM Mono,monospace",fontSize:12}}>
                      🚗 {v.reg} — {v.make} {v.model} {v.year}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {/* Financial summary */}
            <div style={{display:"flex",gap:10,marginBottom:14,flexWrap:"wrap"}}>
              {[["Total Billed",totalBilled,"var(--accent)"],["Total Paid",totalPaidC,"var(--green)"],["Outstanding",outstanding,outstanding>0?"var(--red)":"var(--green)"]].map(([l,v,c])=>(
                <div key={l} className="card" style={{padding:"10px 16px",flex:1,minWidth:130}}>
                  <div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>{l}</div>
                  <div style={{fontWeight:700,fontSize:17,fontFamily:"Rajdhani,sans-serif",color:c}}>{fmt(v)}</div>
                </div>
              ))}
            </div>
            {/* Jobs history */}
            {scJobs.length>0&&(
              <div className="card" style={{overflow:"auto",marginBottom:14}}>
                <div style={{padding:"10px 14px",fontWeight:700,fontSize:13,borderBottom:"1px solid var(--border)"}}>🔧 Job History</div>
                <table className="tbl" style={{width:"100%"}}>
                  <thead><tr><th>Job ID</th><th>Vehicle</th><th>Date In</th><th>Complaint</th><th>Status</th><th>Invoice</th></tr></thead>
                  <tbody>
                    {scJobs.map(j=>{
                      const inv=jobInvoice(j.id);
                      return (
                        <tr key={j.id} style={{cursor:"pointer"}} onClick={()=>{setActiveJob(j);setView("job");}}>
                          <td><code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{j.id}</code></td>
                          <td><code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{j.vehicle_reg||"—"}</code></td>
                          <td style={{fontSize:12}}>{j.date_in}</td>
                          <td style={{fontSize:12,color:"var(--text2)",maxWidth:200,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{j.complaint||"—"}</td>
                          <td><span className="badge" style={{background:ST_BG[j.status],color:ST_COLOR[j.status],fontSize:11}}>{j.status}</span></td>
                          <td>{inv?<span style={{fontWeight:700,color:inv.status==="paid"?"var(--green)":"var(--red)",fontFamily:"Rajdhani,sans-serif"}}>{fmt(inv.total)} {inv.status==="paid"?"✅":"⏳"}</span>:<span style={{color:"var(--text3)",fontSize:12}}>—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {/* Invoices */}
            {scInvoices.length>0&&(
              <div className="card" style={{overflow:"auto",marginBottom:14}}>
                <div style={{padding:"10px 14px",fontWeight:700,fontSize:13,borderBottom:"1px solid var(--border)"}}>🧾 Invoice History</div>
                <table className="tbl" style={{width:"100%"}}>
                  <thead><tr><th>Invoice ID</th><th>Date</th><th style={{textAlign:"right"}}>Total</th><th style={{textAlign:"right"}}>Paid</th><th style={{textAlign:"right"}}>Balance</th><th>Status</th></tr></thead>
                  <tbody>
                    {scInvoices.map(inv=>{
                      const bal=(+inv.total||0)-(+inv.paid_amount||0);
                      const sc2=inv.status==="paid"?"var(--green)":inv.status==="partial"?"var(--yellow)":"var(--red)";
                      const sb2=inv.status==="paid"?"rgba(52,211,153,.12)":inv.status==="partial"?"rgba(251,191,36,.12)":"rgba(248,113,113,.12)";
                      return (
                        <tr key={inv.id}>
                          <td><code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{inv.id}</code></td>
                          <td style={{fontSize:12}}>{inv.invoice_date}</td>
                          <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:700}}>{fmt(inv.total)}</td>
                          <td style={{textAlign:"right",color:"var(--green)",fontFamily:"Rajdhani,sans-serif"}}>{+inv.paid_amount>0?fmt(inv.paid_amount):"—"}</td>
                          <td style={{textAlign:"right",fontWeight:700,color:bal>0?"var(--red)":"var(--green)",fontFamily:"Rajdhani,sans-serif"}}>{fmt(bal)}</td>
                          <td><span className="badge" style={{background:sb2,color:sc2,fontSize:11}}>{inv.status==="paid"?"✅ Paid":inv.status==="partial"?"💛 Partial":"⏳ Unpaid"}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>)}
          {!sc&&<div className="card" style={{textAlign:"center",padding:36,color:"var(--text3)"}}>Select a customer above to view their statement</div>}
        </>);
      })()}

      {/* ══════════════ REPORT TAB ══════════════ */}
      {wsTab==="report"&&(()=>{
        const now=new Date();
        const thisMonth=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
        const lastMonth=new Date(now.getFullYear(),now.getMonth()-1,1);
        const jobsThisMonth=jobs.filter(j=>(j.date_in||"").startsWith(thisMonth));
        const invThisMonth=invoices.filter(i=>(i.invoice_date||"").startsWith(thisMonth));
        const revThisMonth=invThisMonth.reduce((s,i)=>s+(+i.total||0),0);
        // Status breakdown
        const byStatus=["Pending","Checkup","In Progress","Quoting","Ordered","Done","Delivered"].map(s=>([s,jobs.filter(j=>j.status===s).length]));
        // Licence renewals submitted by this workshop, by status
        const RENEWAL_STATUS_COLOR={pending:"var(--yellow)",submitted:"var(--blue)",completed:"var(--green)",cancelled:"var(--red)"};
        const renewalsByStatus=["pending","submitted","completed","cancelled"].map(s=>([s,wsLicenceRenewals.filter(r=>(r.status||"pending")===s).length]));
        // Top customers by revenue
        const custRev={};
        invoices.forEach(inv=>{ const k=inv.invoice_customer||"Unknown"; custRev[k]=(custRev[k]||0)+(+inv.total||0); });
        const topCust=Object.entries(custRev).sort((a,b)=>b[1]-a[1]).slice(0,5);

        // Time-saved stat card — mirrors the workshop_job_cycle_hours DB view's
        // filter/median logic client-side (reopen_count=0, closed_at set, not backfilled).
        // Keep this the single source of truth for the exclusion rule; don't
        // reimplement it elsewhere (see /plan-eng-review DRY finding).
        // Base unit is hours, not days — most jobs here are same-day 1-2 hour
        // turnarounds, so "days" rounds everything to 0/1 and hides the signal.
        const fmtDuration=(h)=>h<48?`${h.toFixed(1)} hours`:`${(h/24).toFixed(1)} days`;
        const cycleHours=jobs
          .filter(j=>j.closed_at&&!(+j.reopen_count>0)&&!j.is_backfilled)
          .map(j=>(new Date(j.closed_at)-new Date(j.created_at))/3600000)
          .filter(h=>Number.isFinite(h)&&h>=0)
          .sort((a,b)=>a-b);
        const cycleN=cycleHours.length;
        const cycleMedian=cycleN===0?null:cycleN%2===1?cycleHours[(cycleN-1)/2]:(cycleHours[cycleN/2-1]+cycleHours[cycleN/2])/2;
        const paperBaseline=+wsProfile?.paper_baseline_hours||0;
        const cycleDelta=(paperBaseline>0&&cycleMedian!==null)?paperBaseline-cycleMedian:null;

        return (<>
          {/* KPI cards */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))",gap:12,marginBottom:20}}>
            {/* Time Saved — always first (see /office-hours design doc 20260717) */}
            <div className="card" style={{padding:"12px 14px"}}>
              <div style={{fontSize:18,marginBottom:4}}>⏱</div>
              <div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>Time Saved</div>
              {cycleN===0?(
                <>
                  <div style={{fontWeight:700,fontSize:15,color:"var(--text2)"}}>No data yet</div>
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{paperBaseline>0?"Baseline set — waiting for first completed job":"Tracking starts after your first completed job"}</div>
                </>
              ):cycleN<10?(
                <>
                  <div style={{fontWeight:700,fontSize:15,color:"var(--text2)"}}>Still collecting data</div>
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{cycleN} / 10 jobs tracked</div>
                </>
              ):cycleDelta!==null&&cycleDelta>0?(
                <>
                  <div style={{fontWeight:700,fontSize:15,fontFamily:"Rajdhani,sans-serif",color:"var(--green)"}}>+{fmtDuration(cycleDelta)}</div>
                  <div style={{fontSize:11,color:"var(--text2)",marginTop:2}}>faster than paper</div>
                </>
              ):(
                <>
                  <div style={{fontWeight:700,fontSize:15,fontFamily:"Rajdhani,sans-serif",color:"var(--blue)"}}>{fmtDuration(cycleMedian)}</div>
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{cycleN} jobs tracked{paperBaseline>0?"":" · no paper baseline set"}</div>
                </>
              )}
            </div>
            {[
              ["Total Jobs",jobs.length,"var(--blue)","🔧"],
              ["This Month Jobs",jobsThisMonth.length,"var(--blue)","📅"],
              ["Active Jobs",jobs.filter(j=>j.status==="In Progress").length,"var(--yellow)","⚙️"],
              ["Pending Quotes",quotes.filter(q=>["draft","sent"].includes(q.status)).length,"var(--blue)","📝"],
              ["Total Invoiced",fmt(totalInvoiced),"var(--accent)","🧾"],
              ["This Month Rev",fmt(revThisMonth),"var(--accent)","📈"],
              ["Collected",fmt(totalPaid),"var(--green)","💚"],
              ["Outstanding",fmt(totalOutstanding),"var(--red)","⚠️"],
              ["Renewals Submitted",wsLicenceRenewals.length,"#22d3ee","🪪"],
            ].map(([l,v,c,ic])=>(
              <div key={l} className="card" style={{padding:"12px 14px"}}>
                <div style={{fontSize:18,marginBottom:4}}>{ic}</div>
                <div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>{l}</div>
                <div style={{fontWeight:700,fontSize:15,fontFamily:"Rajdhani,sans-serif",color:c}}>{v}</div>
              </div>
            ))}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:14,flexWrap:"wrap"}}>
            {/* Job status breakdown */}
            <div className="card" style={{padding:14}}>
              <div style={{fontWeight:700,marginBottom:12,fontSize:13}}>📊 Jobs by Status</div>
              {byStatus.map(([s,cnt])=>(
                <div key={s} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <span className="badge" style={{background:ST_BG[s],color:ST_COLOR[s],fontSize:12}}>{s}</span>
                  <div style={{flex:1,margin:"0 10px",height:6,background:"var(--surface2)",borderRadius:3,overflow:"hidden"}}>
                    <div style={{width:`${jobs.length?cnt/jobs.length*100:0}%`,height:"100%",background:ST_COLOR[s],borderRadius:3}}/>
                  </div>
                  <span style={{fontWeight:700,minWidth:24,textAlign:"right"}}>{cnt}</span>
                </div>
              ))}
            </div>
            {/* Top customers */}
            <div className="card" style={{padding:14}}>
              <div style={{fontWeight:700,marginBottom:12,fontSize:13}}>🏆 Top Customers by Revenue</div>
              {topCust.length===0&&<div style={{color:"var(--text3)",fontSize:13}}>No invoices yet</div>}
              {topCust.map(([name,rev],i)=>(
                <div key={name} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,fontSize:13}}>
                  <span style={{color:"var(--text3)",marginRight:8,minWidth:18}}>#{i+1}</span>
                  <span style={{flex:1,fontWeight:i===0?700:400,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{name}</span>
                  <span style={{fontWeight:700,fontFamily:"Rajdhani,sans-serif",color:"var(--accent)",marginLeft:8}}>{fmt(rev)}</span>
                </div>
              ))}
            </div>
            {/* Licence renewals submitted by this workshop, by status */}
            <div className="card" style={{padding:14}}>
              <div style={{fontWeight:700,marginBottom:12,fontSize:13}}>🪪 Renewals by Status</div>
              {wsLicenceRenewals.length===0&&<div style={{color:"var(--text3)",fontSize:13}}>No renewals submitted yet</div>}
              {wsLicenceRenewals.length>0&&renewalsByStatus.map(([s,cnt])=>(
                <div key={s} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <span className="badge" style={{background:`${RENEWAL_STATUS_COLOR[s]}20`,color:RENEWAL_STATUS_COLOR[s],fontSize:12,textTransform:"capitalize"}}>{s}</span>
                  <div style={{flex:1,margin:"0 10px",height:6,background:"var(--surface2)",borderRadius:3,overflow:"hidden"}}>
                    <div style={{width:`${wsLicenceRenewals.length?cnt/wsLicenceRenewals.length*100:0}%`,height:"100%",background:RENEWAL_STATUS_COLOR[s],borderRadius:3}}/>
                  </div>
                  <span style={{fontWeight:700,minWidth:24,textAlign:"right"}}>{cnt}</span>
                </div>
              ))}
            </div>
          </div>
          {/* Monthly table */}
          {(()=>{
            const monthMap={};
            invoices.forEach(inv=>{
              const m=(inv.invoice_date||"").slice(0,7);
              if(!m) return;
              if(!monthMap[m]) monthMap[m]={month:m,count:0,revenue:0,paid:0};
              monthMap[m].count++;
              monthMap[m].revenue+=(+inv.total||0);
              monthMap[m].paid+=(+inv.paid_amount||0);
            });
            const months=Object.values(monthMap).sort((a,b)=>b.month.localeCompare(a.month)).slice(0,12);
            if(!months.length) return null;
            return (
              <div className="card" style={{overflow:"auto",marginTop:14}}>
                <div style={{padding:"10px 14px",fontWeight:700,fontSize:13,borderBottom:"1px solid var(--border)"}}>📅 Monthly Revenue</div>
                <table className="tbl" style={{width:"100%"}}>
                  <thead><tr><th>Month</th><th style={{textAlign:"right"}}>Invoices</th><th style={{textAlign:"right"}}>Revenue</th><th style={{textAlign:"right"}}>Collected</th><th style={{textAlign:"right"}}>Outstanding</th></tr></thead>
                  <tbody>
                    {months.map(m=>(
                      <tr key={m.month}>
                        <td style={{fontWeight:m.month===thisMonth?700:400,color:m.month===thisMonth?"var(--accent)":"inherit"}}>{m.month}{m.month===thisMonth?" ⬅ current":""}</td>
                        <td style={{textAlign:"right"}}>{m.count}</td>
                        <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontWeight:700}}>{fmt(m.revenue)}</td>
                        <td style={{textAlign:"right",color:"var(--green)",fontFamily:"Rajdhani,sans-serif"}}>{fmt(m.paid)}</td>
                        <td style={{textAlign:"right",color:m.revenue-m.paid>0?"var(--red)":"var(--green)",fontFamily:"Rajdhani,sans-serif"}}>{fmt(m.revenue-m.paid)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
          <WsPerformanceReport wsId={wsId} jobs={jobs} jobItems={jobItems}/>
        </>);
      })()}

      {/* ── Modals ── */}
      {manualBk&&(()=>{
        const set=(k)=>(e)=>setManualBk(p=>({...p,[k]:e.target.value}));
        const save=async()=>{
          const bkWsId=wsId||(filterWs!=="__all__"?filterWs:null);
          if(!bkWsId){alert("Select a workshop first (top-left workshop filter)");return;}
          if(!manualBk.customer_name.trim()||!manualBk.customer_phone.trim()){alert("Customer name and phone are required");return;}
          setManualBkSaving(true);
          try{
            await api.insert("workshop_bookings",{
              id:"WB-"+Date.now()+"-"+Math.floor(Math.random()*9000+1000),
              workshop_id:bkWsId,
              customer_name:manualBk.customer_name.trim(),
              customer_phone:manualBk.customer_phone.trim(),
              vehicle_reg:manualBk.vehicle_reg.trim().toUpperCase(),
              vehicle_make:manualBk.vehicle_make.trim(),
              vehicle_model:manualBk.vehicle_model.trim(),
              complaint:manualBk.complaint.trim(),
              preferred_date:manualBk.preferred_date||null,
              status:"pending",
            });
            if(onRefreshBookings) await onRefreshBookings();
            setManualBk(null);
          }catch(e){alert("Failed to save booking: "+(e?.message||e));}
          finally{setManualBkSaving(false);}
        };
        return (
          <Overlay onClose={()=>setManualBk(null)}>
            <MHead title="🗓️ Add Booking" onClose={()=>setManualBk(null)}/>
            <div style={{fontSize:12,color:"var(--text3)",marginBottom:12}}>For phone or walk-in bookings — the card lands in the Booking column, ready to confirm into a job.</div>
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              <input className="inp" placeholder="Customer name *" value={manualBk.customer_name} onChange={set("customer_name")}/>
              <input className="inp" placeholder="Phone *" value={manualBk.customer_phone} onChange={set("customer_phone")}/>
              <div style={{display:"flex",gap:8}}>
                <input className="inp" placeholder="Vehicle reg" style={{flex:1,textTransform:"uppercase"}} value={manualBk.vehicle_reg} onChange={set("vehicle_reg")}/>
                <input className="inp" type="date" title="Preferred date" style={{flex:1}} value={manualBk.preferred_date} onChange={set("preferred_date")}/>
              </div>
              <div style={{display:"flex",gap:8}}>
                <input className="inp" placeholder="Make" style={{flex:1}} value={manualBk.vehicle_make} onChange={set("vehicle_make")}/>
                <input className="inp" placeholder="Model" style={{flex:1}} value={manualBk.vehicle_model} onChange={set("vehicle_model")}/>
              </div>
              <textarea className="inp" rows={2} placeholder="Complaint / reason for visit" value={manualBk.complaint} onChange={set("complaint")}/>
              <button className="btn btn-primary" disabled={manualBkSaving} onClick={save}>{manualBkSaving?"Saving…":"💾 Save Booking"}</button>
            </div>
          </Overlay>
        );
      })()}
      {deleteWsOpen&&(()=>{
        const wsName=wsProfiles.find(p=>String(p.id)===String(actingAsWsId))?.name||actingAsWsId;
        const counts=[
          ["Jobs",jobs.length],["Customers",wsCustomers.length],["Vehicles",wsVehicles.length],
          ["Invoices",invoices.length],["Quotes",quotes.length],["Bookings",wsBookings.length],
          ["WS Stock items",wsStock.length],["Services",wsServices.length],["Suppliers",wsSuppliers.length],
          ["Purchase Orders",wsPurchaseOrders.length],["Licence Renewals",wsLicenceRenewals.length],
          ["Documents",wsDocs.length],
        ];
        const nonZero=counts.filter(([,n])=>n>0);
        const isEmpty=nonZero.length===0;
        const canDelete=isEmpty||deleteWsTyped.trim().toLowerCase()===wsName.trim().toLowerCase();
        return (
          <Overlay onClose={()=>!deleteWsBusy&&setDeleteWsOpen(false)}>
            <MHead title={`🗑 Delete Workshop — ${wsName}`} onClose={()=>!deleteWsBusy&&setDeleteWsOpen(false)}/>
            {isEmpty ? (
              <div style={{fontSize:13,color:"var(--text2)",marginBottom:16}}>
                This workshop has no jobs, customers, vehicles, invoices, quotes, bookings, stock, services, suppliers,
                purchase orders, licence renewals, or documents. Deleting it will remove the account and its login permanently.
              </div>
            ) : (
              <>
                <div style={{fontSize:13,color:"var(--red)",fontWeight:700,marginBottom:8}}>
                  ⚠ This workshop still has data — deleting it removes all of the following permanently, with no undo:
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:4,marginBottom:14,background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"10px 12px"}}>
                  {nonZero.map(([label,n])=>(
                    <div key={label} style={{display:"flex",justifyContent:"space-between",fontSize:12.5}}>
                      <span style={{color:"var(--text2)"}}>{label}</span>
                      <span style={{fontWeight:700,color:"var(--text)"}}>{n}</span>
                    </div>
                  ))}
                </div>
                <div style={{fontSize:12.5,color:"var(--text3)",marginBottom:6}}>
                  Type the workshop name (<b style={{color:"var(--text2)"}}>{wsName}</b>) below to confirm:
                </div>
                <input className="inp" value={deleteWsTyped} onChange={e=>setDeleteWsTyped(e.target.value)}
                  placeholder={wsName} style={{marginBottom:14}}/>
              </>
            )}
            <div style={{display:"flex",gap:8}}>
              <button className="btn btn-ghost" style={{flex:1}} disabled={deleteWsBusy} onClick={()=>setDeleteWsOpen(false)}>Cancel</button>
              <button className="btn btn-primary" style={{flex:2,background:canDelete?"var(--red)":undefined,opacity:canDelete?1:.5}}
                disabled={!canDelete||deleteWsBusy}
                onClick={async()=>{
                  setDeleteWsBusy(true);
                  try{
                    await onDeleteWorkshopAccount(actingAsWsId);
                    setDeleteWsOpen(false);
                  }catch(e){ alert(`❌ Failed to delete workshop: ${e.message||e}`); }
                  finally{ setDeleteWsBusy(false); }
                }}>
                {deleteWsBusy?"⏳ Deleting…":"🗑 Delete Permanently"}
              </button>
            </div>
          </Overlay>
        );
      })()}
      {bookIn&&(
        <BookInModal wsCustomers={wsCustomers} wsVehicles={wsVehicles} vehicles={vehicles} jobs={jobs} settings={settings} userCtx={userCtx}
          onSaveJob={async(d)=>{ await onSaveJob(d); setBookIn(false); }}
          onReopenJob={async(d)=>{ await onSaveJob(d); setBookIn(false); setActiveJob(d); setView("job"); }}
          onManual={wsLocked?null:()=>{ setBookIn(false); setEditJob({
            customer_name:"",customer_phone:"",vehicle_reg:"",vehicle_make:"",
            vehicle_model:"",vehicle_year:"",vehicle_color:"",vin:"",engine_no:"",mileage:"",
            complaint:"",diagnosis:"",mechanic:"",date_in:new Date().toISOString().slice(0,10),
            date_out:"",notes:"",status:"Pending"
          }); }}
          onClose={()=>setBookIn(false)} t={t}/>
      )}
      {editJob&&(
        <WorkshopJobModal job={editJob} wsCustomers={wsCustomers} wsVehicles={wsVehicles} jobs={jobs} wsId={wsId}
          onSave={async(d,onProgress)=>{ await onSaveJob(d,onProgress); setEditJob(null); }}
          onReopenJob={async(d)=>{ await onSaveJob(d); setEditJob(null); }}
          onClose={()=>setEditJob(null)} t={t}/>
      )}

      {/* ── Kanban: create invoice modal ── */}
      {kanbanInvOpen&&kanbanInvJob&&(()=>{
        const kItems = jobItems.filter(i=>i.job_id===kanbanInvJob.id);
        return (
          <WorkshopInvoiceModal
            job={kanbanInvJob} items={kItems}
            settings={settings}
            prefill={{invCust:kanbanInvJob.customer_name||"",invPhone:kanbanInvJob.customer_phone||"",invEmail:"",dueDate:"",notes:""}}
            onSave={async(inv)=>{ await onSaveInvoice(inv); setKanbanInvJob(null); setKanbanInvOpen(false); }}
            onClose={()=>setKanbanInvOpen(false)} t={t}/>
        );
      })()}

      {/* ── Kanban: payment modal ── */}
      {kanbanPayJob&&(()=>{
        const payInv = jobInvoice(kanbanPayJob.id);
        if(!payInv) return null;
        return (
          <WsPaymentModal
            invoice={payInv}
            settings={settings}
            onSave={async(data)=>{ await onUpdateInvoice(payInv.id,data); setKanbanPayJob(null); }}
            onClose={()=>setKanbanPayJob(null)}/>
        );
      })()}

      {/* ── Booking cancel modal ── */}
      {bkCancelModal&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.65)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div className="card" style={{width:"100%",maxWidth:400,padding:24,display:"flex",flexDirection:"column",gap:14}}>
            <div style={{fontWeight:700,fontSize:16}}>❌ Cancel Booking</div>
            <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px",fontSize:13}}>
              <div><strong>{bkCancelModal.booking.vehicle_reg}</strong> — {bkCancelModal.booking.customer_name}</div>
              <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>{bkCancelModal.booking.customer_phone}</div>
              {bkCancelModal.booking.preferred_date&&<div style={{fontSize:12,color:"var(--blue)",marginTop:2}}>📅 {bkCancelModal.booking.preferred_date}</div>}
            </div>
            <div>
              <div style={{fontSize:12,fontWeight:600,color:"var(--text3)",marginBottom:5}}>REASON (optional — sent to customer via WhatsApp)</div>
              <textarea className="inp" rows={2} placeholder="e.g. No availability on that date" value={bkCancelReason} onChange={e=>setBkCancelReason(e.target.value)} style={{resize:"vertical"}}/>
            </div>
            <div style={{display:"flex",gap:8,marginTop:4,flexWrap:"wrap"}}>
              <button className="btn btn-ghost" style={{flex:"1 1 80px"}} onClick={()=>setBkCancelModal(null)}>Back</button>
              <button className="btn" style={{flex:"1 1 120px",background:"rgba(248,113,113,.15)",color:"var(--red)",border:"1px solid rgba(248,113,113,.3)"}}
                onClick={async()=>{
                  await onPatchWsBooking(bkCancelModal.booking.id,{status:"cancelled"});
                  setBkCancelModal(null);
                }}>
                ❌ Cancel Booking
              </button>
              {bkCancelModal.booking.customer_phone&&(
                <a href={bkWaLink(bkCancelModal.booking,"cancel",bkCancelReason)} target="_blank" rel="noreferrer"
                  className="btn" style={{flex:"1 1 160px",background:"rgba(37,211,102,.15)",color:"#25D366",border:"1px solid rgba(37,211,102,.3)",textDecoration:"none",textAlign:"center",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}
                  onClick={async()=>{
                    await onPatchWsBooking(bkCancelModal.booking.id,{status:"cancelled"});
                    setBkCancelModal(null);
                  }}>
                  📱 Cancel + WhatsApp
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Booking delete confirmation modal ── */}
      {bkDeleteModal&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.65)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div className="card" style={{width:"100%",maxWidth:400,padding:24,display:"flex",flexDirection:"column",gap:14}}>
            <div style={{fontWeight:700,fontSize:16}}>🗑️ Delete Booking</div>
            <div style={{background:"var(--surface2)",borderRadius:8,padding:"10px 12px",fontSize:13}}>
              <div><strong>{bkDeleteModal.booking.vehicle_reg}</strong> — {bkDeleteModal.booking.customer_name}</div>
              <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>{bkDeleteModal.booking.customer_phone}</div>
            </div>
            <div>
              <div style={{fontSize:12,fontWeight:600,color:"var(--text3)",marginBottom:5}}>YOUR NAME *</div>
              <input className="inp" autoFocus placeholder="Who is deleting this?" value={bkDeleteBy} onChange={e=>setBkDeleteBy(e.target.value)}/>
            </div>
            <div>
              <div style={{fontSize:12,fontWeight:600,color:"var(--text3)",marginBottom:5}}>REASON *</div>
              <textarea className="inp" rows={3} placeholder="Why is this booking being deleted?" value={bkDeleteReason} onChange={e=>setBkDeleteReason(e.target.value)} style={{resize:"vertical"}}/>
            </div>
            <div style={{display:"flex",gap:8,marginTop:4}}>
              <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setBkDeleteModal(null)} disabled={bkDeleting}>Cancel</button>
              <button className="btn" style={{flex:1,background:"rgba(248,113,113,.15)",color:"var(--red)",border:"1px solid rgba(248,113,113,.3)"}}
                disabled={bkDeleting||!bkDeleteReason.trim()||!bkDeleteBy.trim()}
                onClick={async()=>{
                  setBkDeleting(true);
                  await onDeleteWsBooking(bkDeleteModal.booking.id,{deleted_by:bkDeleteBy.trim(),deleted_reason:bkDeleteReason.trim()});
                  setBkDeleteModal(null); setBkDeleting(false);
                }}>
                {bkDeleting?"⏳ Deleting…":"🗑️ Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// VEHICLE CHECK-IN CHECKLIST ITEMS
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// OCR QUOTE MODAL — scan supplier screenshot → extract prices
// ═══════════════════════════════════════════════════════════════
// Best-guess supplier part number in a line of text: "Part no: X123", else the first 5+ char
// letters/digits token containing a digit (skips sizes like 282mm and prices like R1462). "" if none.
function extractPartNo(s) {
  const str = String(s||"");
  const lab = str.match(/\b(?:part\s*(?:no|nr|number|#)|p\/n)\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9-]{3,})/i);
  if(lab) return lab[1].toUpperCase();
  for(const m of str.matchAll(/\b[A-Z0-9][A-Z0-9-]{4,}\b/gi)) {
    const tok = m[0];
    // Real part numbers mix letters and digits (ADC5149); bare digits only count when long. This
    // also rejects year ranges like "16-21" when OCR misses the item number column.
    if(!(/\d/.test(tok)&&/[A-Z]/i.test(tok)) && !/^\d{6,}$/.test(tok)) continue;
    if(/^\d+(mm|cm|kg|ml|l|v|a|w)$/i.test(tok) || /^R\d+$/i.test(tok)) continue;
    return tok.toUpperCase();
  }
  return "";
}

function OcrQuoteModal({parts=[], onApply, onClose}) {
  const [stage,    setStage]    = useState("upload"); // upload | scanning | review
  const [imgSrc,   setImgSrc]   = useState(null);
  const [progress, setProgress] = useState(0);
  const [rawText,  setRawText]  = useState("");
  const [rows,     setRows]     = useState([]); // [{desc, qty, price, partIdx}]
  const [zoomed,   setZoomed]   = useState(false);
  const fileRef    = useRef(); // gallery / files (no capture)
  const cameraRef  = useRef(); // camera only (capture="environment")

  // Parse OCR text into candidate rows
  const parseText = (text) => {
    const SKIP = /^(sub\s*total|vat|total|tax|gst|discount|amount due|balance)\b/i;
    // Recover garbled price tokens: T4328→743.28, L168→ (letters mixed with digits)
    const tryHealPrice = (tok) => {
      if(!/[A-Z]/.test(tok) || !/\d/.test(tok)) return null;
      const h = tok.replace(/O/g,"0").replace(/[Il]/g,"1").replace(/S/g,"5")
                   .replace(/T/g,"7").replace(/B/g,"8").replace(/G/g,"9");
      if(/^\d{4,7}$/.test(h)) return parseFloat(h.slice(0,-2)+"."+h.slice(-2));
      return null;
    };
    // Normalise SA-format number string: "1 450,00" → 1450.00
    const normNum = (s) => {
      // Remove vertical line separators (commonly OCR-read from table borders)
      // Patterns: " | ", " |", "| " → single space
      let n = s.replace(/\s*\|\s*/g, " ");
      
      // Space-thousands with COMMA only (true SA format)
      // In SA, numbers have NO spaces, so space = field separator (qty vs price)
      // ONLY merge "1 450,00" format (comma-decimal), NOT "1 904.50" (already has dot)
      // Pattern: 1 followed by space + exactly 3 digits + COMMA + 2 digits
      n = n.replace(/(?<!\d)(1)\s+(\d{3}),(\d{2})(?!\d)/g,"1$2.$3");
      
      // comma-thousands: 1,450.00
      n = n.replace(/(\d),(\d{3})(?=[.,\s]|$)/g,"$1$2");
      // comma-decimal: 450,00 → 450.00
      n = n.replace(/(\d),(\d{2})(?!\d)/g,"$1.$2");
      return n;
    };
    const lines = text.split("\n").map(l=>l.trim()).filter(Boolean);
    const candidates = [];
    for(const line of lines){
      if(SKIP.test(line)) continue;
      // Strip leading item/part codes (3-6 digit standalone numbers at line start)
      const stripped = line.replace(/^\d{3,6}\s+/,"");
      // Strip trailing single-letter VAT codes (S, Z, E, T at end of line)
      const clean = stripped.replace(/\s+[A-Z]\s*$/,"");
      // Strip bin location codes like "JH.4", "JD.23", "JD.8C", "J.VB.1" (letters.alphanumeric)
      // This prevents them from interfering with qty/price extraction
      const noBinCodes = clean.replace(/\s[A-Z]{1,4}\.\s*[\dA-Z]{0,4}(?=\s|$)/g, " ");
      const norm = normNum(noBinCodes);
      // Primary: decimal prices (no spaces allowed in digit group — prevents qty being merged)
      const nums = [...norm.matchAll(/R?\s*(\d+\.\d{2})/g)].map(m=>+m[1]);
      // Secondary: recover garbled tokens like "T4328" → 743.28
      for(const m of norm.matchAll(/\b([A-Z][A-Z0-9]{3,6}|[A-Z0-9]{1,4}[A-Z][A-Z0-9]{1,4})\b/g)){
        const v = tryHealPrice(m[1]);
        if(v && v > 10 && !nums.some(n=>Math.abs(n-v)<0.01)) nums.push(v);
      }
      if(!nums.length) continue;
      // Extract qty: prefer 2-digit quantities, then 1-digit, then default to 1
      // This helps avoid picking up stray "1" OCR artifacts
      // Look for all qty candidates (1-99)
      const allQtys = [...norm.matchAll(/(?<![A-Za-z.\d])([1-9][0-9]?)(?![A-Za-z.\d])/g)];
      let qty = 1;
      if(allQtys.length > 0) {
        // Prefer 2-digit quantities (10-99) over single-digit ones
        const twoDigit = allQtys.find(m => +m[1] >= 10);
        if(twoDigit) {
          qty = +twoDigit[1];
        } else {
          // If no 2-digit qty found, only use single-digit if it's not obviously a line artifact
          // (Line artifacts are usually solitary "1" followed by whitespace and a price)
          const firstQty = +allQtys[0][1];
          // Take the first qty candidate unless it's a suspicious solitary "1"
          if(!(firstQty === 1 && allQtys.length === 1 && nums.length >= 1)) {
            qty = firstQty;
          }
        }
      }
      // When qty>1 and two prices where larger ≈ smaller × qty, prefer the unit price
      let price = Math.max(...nums);
      if(qty > 1 && nums.length >= 2){
        const sorted = [...nums].sort((a,b)=>a-b);
        const unit = sorted[0], total = sorted[sorted.length-1];
        if(Math.abs(total - unit*qty) / total < 0.05) price = unit;
      }
      if(price < 1) continue;
      // Strip prices, item codes, bin codes, VAT codes from description
      const desc = norm
        .replace(/[A-Z]{1,4}\.\d+/g,"")           // bin codes: JC.27
        .replace(/R?\s*\d+\.\d{2}/g,"")            // decimal prices
        .replace(/\b[A-Z][A-Z0-9]{3,6}\b/g,"")    // garbled tokens
        .replace(/\d+\.?\d*\s*%/g,"")              // percentages
        .replace(/[[\]|!]/g," ").replace(/\s+/g," ").trim();
      if(desc.length < 2) continue;
      const dl = desc.toLowerCase();
      const partIdx = parts.findIndex(p=>
        dl.includes(p.toLowerCase().slice(0,6)) || p.toLowerCase().includes(dl.slice(0,6))
      );
      candidates.push({desc, qty, price, partIdx, partNo: extractPartNo(line)});
    }
    return candidates;
  };

  const runOcr = async (src) => {
    setStage("scanning");
    setProgress(0);
    try {
      // Preprocess: upscale + grayscale + contrast boost for better OCR
      const processed = await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          // Scale up to at least 1800px wide for table text
          const scale = Math.max(1, 1800 / img.width);
          const w = Math.round(img.width  * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement("canvas");
          canvas.width  = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const d = ctx.getImageData(0, 0, w, h);
          for (let i = 0; i < d.data.length; i += 4) {
            // Grayscale (luminance formula)
            const g = Math.round(0.299*d.data[i] + 0.587*d.data[i+1] + 0.114*d.data[i+2]);
            // Contrast stretch: push away from mid-grey
            const c = g < 160 ? Math.max(0, g - 40) : Math.min(255, g + 40);
            d.data[i] = d.data[i+1] = d.data[i+2] = c;
            d.data[i+3] = 255;
          }
          ctx.putImageData(d, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        };
        img.src = src;
      });

      const worker = await createWorker("eng", 1, {
        logger: m => { if(m.status==="recognizing text") setProgress(Math.round(m.progress*100)); },
      });
      // PSM 6 = assume a single uniform block of text (works better for tables)
      await worker.setParameters({ tessedit_pageseg_mode: "6" });
      const { data: { text } } = await worker.recognize(processed);
      await worker.terminate();
      setRawText(text);
      setRows(parseText(text));
      setStage("review");
    } catch(e) {
      alert("OCR failed: "+e.message);
      setStage("upload");
    }
  };

  const onFile = (file) => {
    if(!file) return;
    const reader = new FileReader();
    reader.onload = e => { setImgSrc(e.target.result); runOcr(e.target.result); };
    reader.readAsDataURL(file);
  };

  // Global paste listener — works anywhere while modal is open
  useEffect(() => {
    if(stage !== "upload") return;
    const handle = (e) => {
      const items = e.clipboardData?.items;
      if(!items) return;
      for(const item of items){
        if(item.type.startsWith("image/")){
          e.preventDefault();
          onFile(item.getAsFile());
          break;
        }
      }
    };
    document.addEventListener("paste", handle);
    return () => document.removeEventListener("paste", handle);
  }, [stage]);

  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      for(const item of items){
        const imgType = item.types.find(t=>t.startsWith("image/"));
        if(imgType){
          const blob = await item.getType(imgType);
          onFile(new File([blob],"paste.png",{type:imgType}));
          return;
        }
      }
      alert("No image in clipboard — copy an image first, then tap Paste.");
    } catch {
      alert("Cannot access clipboard. Use 'Choose from Gallery' below instead.");
    }
  };

  const setRow = (i, k, v) => setRows(p=>p.map((r,idx)=>idx===i?{...r,[k]:v}:r));
  const delRow = (i) => setRows(p=>p.filter((_,idx)=>idx!==i));

  const apply = () => {
    // Build price map: partIdx → price (or desc → price for unmatched)
    const mapped = rows.filter(r=>+r.price>0).map(r=>({
      partIdx: r.partIdx,
      desc:    r.desc,
      price:   +r.price,
      qty:     +r.qty||1,
      partNo:  r.partNo||"",
    }));
    onApply(mapped);
  };

  return (
    <Overlay onClose={onClose} wide>
      <MHead title="📷 Scan Supplier Quote" onClose={onClose}/>

      {stage==="upload"&&(
        <div style={{padding:"16px 0"}}>
          {/* Hidden inputs — separate so capture doesn't force camera for gallery */}
          <input ref={fileRef}   type="file" accept="image/*" style={{display:"none"}} onChange={e=>onFile(e.target.files[0])}/>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={e=>onFile(e.target.files[0])}/>

          {/* Primary: Paste button */}
          <button className="btn btn-primary"
            style={{width:"100%",padding:"18px",fontSize:16,fontWeight:700,marginBottom:10,borderRadius:12}}
            onClick={pasteFromClipboard}>
            📋 Paste Image from Clipboard
          </button>
          <div style={{fontSize:11,color:"var(--text3)",textAlign:"center",marginBottom:16}}>
            On phone: copy the WhatsApp image → come back here → tap Paste
            <br/>On PC: Ctrl+C the image → Ctrl+V anywhere on this page
          </div>

          {/* Keyboard paste zone for desktop Ctrl+V */}
          <div
            onPaste={e=>{
              const item=[...e.clipboardData.items].find(i=>i.type.startsWith("image/"));
              if(item){e.preventDefault();onFile(item.getAsFile());}
            }}
            tabIndex={0}
            style={{border:"2px dashed var(--border)",borderRadius:12,padding:"12px",textAlign:"center",color:"var(--text3)",fontSize:12,marginBottom:16,outline:"none",cursor:"text"}}>
            Or click here and press Ctrl+V (desktop)
          </div>

          <div style={{textAlign:"center",color:"var(--text3)",fontSize:12,marginBottom:10}}>— or —</div>

          {/* Two separate buttons: gallery vs camera */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
            <button className="btn btn-ghost" style={{padding:"12px",fontSize:13}} onClick={()=>fileRef.current.click()}>
              🖼️ Gallery / Files
            </button>
            <button className="btn btn-ghost" style={{padding:"12px",fontSize:13}} onClick={()=>cameraRef.current.click()}>
              📷 Take Photo
            </button>
          </div>
          <div style={{fontSize:11,color:"var(--text3)",textAlign:"center"}}>
            Gallery opens saved photos · Camera opens the phone camera
          </div>
        </div>
      )}

      {stage==="scanning"&&(
        <div style={{textAlign:"center",padding:"40px 16px"}}>
          {imgSrc&&<img src={imgSrc} alt="" style={{maxWidth:"100%",maxHeight:200,borderRadius:8,marginBottom:16,objectFit:"contain"}}/>}
          <div style={{fontWeight:600,marginBottom:8}}>Reading image… {progress}%</div>
          <div style={{background:"var(--surface2)",borderRadius:99,height:8,overflow:"hidden",maxWidth:280,margin:"0 auto"}}>
            <div style={{height:"100%",background:"var(--accent)",borderRadius:99,width:`${progress}%`,transition:"width .3s"}}/>
          </div>
        </div>
      )}

      {stage==="review"&&(
        <>
          {/* Warning banner */}
          <div style={{background:"#fef3c7",border:"1px solid #f59e0b",borderRadius:8,padding:"8px 12px",marginBottom:12,fontSize:12,color:"#92400e",display:"flex",gap:8,alignItems:"flex-start"}}>
            <span style={{fontSize:16,flexShrink:0}}>⚠️</span>
            <div>
              <strong>Always verify prices against the original document.</strong>
              {" "}OCR can misread digits — especially on watermarked or photo documents.
              Click any price to correct it before applying.
            </div>
          </div>

          {/* Image (full width, tall) — tap to zoom */}
          <div style={{marginBottom:10}}>
            <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:6}}>
              Original Image — read prices from here
              <span style={{fontWeight:400,textTransform:"none",marginLeft:8,color:"var(--accent)"}}>tap to enlarge 🔍</span>
            </div>
            {imgSrc&&(
              <img src={imgSrc} alt="" onClick={()=>setZoomed(true)}
                style={{width:"100%",borderRadius:8,objectFit:"contain",maxHeight:340,background:"#000",cursor:"zoom-in"}}/>
            )}
          </div>

          {/* Zoom lightbox */}
          {zoomed&&imgSrc&&(
            <div onClick={()=>setZoomed(false)}
              style={{position:"fixed",inset:0,background:"rgba(0,0,0,.92)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center",cursor:"zoom-out"}}>
              <img src={imgSrc} alt="" style={{width:"96vw",height:"94vh",objectFit:"contain",borderRadius:8}}/>
              <button onClick={e=>{e.stopPropagation();setZoomed(false);}}
                style={{position:"absolute",top:16,right:20,background:"rgba(255,255,255,.15)",border:"none",color:"#fff",fontSize:28,width:44,height:44,borderRadius:"50%",cursor:"pointer",lineHeight:1}}>×</button>
            </div>
          )}
          <details style={{marginBottom:12}}>
            <summary style={{fontSize:11,color:"var(--text3)",cursor:"pointer",userSelect:"none"}}>Show raw OCR text</summary>
            <textarea readOnly value={rawText} style={{width:"100%",height:160,fontSize:10,fontFamily:"monospace",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:8,resize:"none",color:"var(--text2)",marginTop:6}}/>
          </details>

          <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:6}}>
            Extracted Items — check &amp; correct each price
          </div>

          {rows.length===0
            ? <div style={{textAlign:"center",padding:20,color:"var(--text3)",fontSize:13}}>
                No price rows detected. The image may be too blurry or the layout unusual.<br/>
                <button className="btn btn-ghost btn-sm" style={{marginTop:8}} onClick={()=>setStage("upload")}>Try another image</button>
              </div>
            : <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:14,maxHeight:260,overflowY:"auto"}}>
                {rows.map((r,i)=>(
                  <div key={i} style={{display:"grid",gridTemplateColumns:"1fr 60px 90px 28px",gap:6,alignItems:"center",background:"var(--surface2)",borderRadius:8,padding:"6px 10px"}}>
                    <div>
                      <div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>OCR: {r.desc}</div>
                      <select className="inp" style={{fontSize:12,padding:"2px 6px"}}
                        value={r.partIdx} onChange={e=>setRow(i,"partIdx",+e.target.value)}>
                        <option value={-1}>— unmatched —</option>
                        {parts.map((p,pi)=><option key={pi} value={pi}>{p}</option>)}
                      </select>
                    </div>
                    <div>
                      <div style={{fontSize:10,color:"var(--text3)",marginBottom:2}}>Qty</div>
                      <input className="inp" type="number" min="1" step="1" value={r.qty}
                        onChange={e=>setRow(i,"qty",e.target.value)} style={{padding:"2px 4px",fontSize:12}}/>
                    </div>
                    <div>
                      <div style={{fontSize:10,color:"#92400e",marginBottom:2,fontWeight:700}}>Price ✏️</div>
                      <input className="inp" type="number" min="0" step="0.01" value={r.price}
                        onChange={e=>setRow(i,"price",e.target.value)}
                        style={{padding:"2px 4px",fontSize:12,background:"#fef3c7",borderColor:"#f59e0b"}}/>
                    </div>
                    <button onClick={()=>delRow(i)} style={{background:"none",border:"none",color:"var(--text3)",cursor:"pointer",fontSize:16,padding:0,lineHeight:1}} title="Remove row">×</button>
                  </div>
                ))}
              </div>
          }

          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setStage("upload")}>↩ Try Again</button>
            <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>Cancel</button>
            {rows.length>0&&<button className="btn btn-primary" style={{flex:2}} onClick={apply}>✅ Apply Prices</button>}
          </div>
        </>
      )}
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// PASTE SUPPLIER REPLY (TEXT) — supplier WhatsApp replies often list
// several variants per part ("132mm - R440 / 138mm - R399"). Paste the
// message, pick the right variant per requested part, prices fill in.
// ═══════════════════════════════════════════════════════════════
function PasteQuoteTextModal({parts=[], onApply, onClose}) {
  const [text,  setText]  = useState("");
  const [stage, setStage] = useState("paste"); // paste | review
  const [groups,setGroups]= useState([]);      // [{header, options:[{label,price}]}]
  const [matches,setMatches]=useState([]);     // partIdx -> group index (-1 none)
  const [sel,   setSel]   = useState({});      // partIdx -> {label, price}

  // "Front b.pads" → ["brake","pad","front"]; "Front disc's" → ["front","disc"]
  const toks=(s)=>(s||"").toLowerCase().replace(/['’`]/g,"").replace(/[^a-z0-9]+/g," ")
    .split(/\s+/).filter(Boolean)
    .map(w=>w==="b"?"brake":w)
    .map(w=>w.length>3?w.replace(/s$/,""):w)
    .filter(w=>w.length>=2);
  const POS=new Set(["front","rear","back","left","right"]);
  const wgt=w=>POS.has(w)?2:1;
  // Shared-token score minus a small penalty for header tokens the part lacks,
  // so "Front disc's" beats "Front b.pads" for "Brake Disc Front"
  const score=(partToks,headToks)=>{
    const P=new Set(partToks); let s=0,miss=0;
    for(const w of new Set(headToks)) P.has(w)?s+=wgt(w):miss++;
    return s>0?s-miss*0.5:0;
  };

  const parseSupplierText=(raw)=>{
    const normPrice=(s)=>{
      let n=s.replace(/\s+/g,"");
      if(/,\d{2}$/.test(n)) n=n.replace(/\./g,"").replace(",",".");
      else n=n.replace(/,/g,"");
      const v=parseFloat(n);
      return isNaN(v)?null:v;
    };
    const lines=raw.split("\n").map(l=>l.trim()).filter(Boolean);
    const gs=[]; let cur=null;
    for(const line of lines){
      if(/^n\/?a\.?$/i.test(line)||/\bnot avail/i.test(line)) continue;
      // Price token: "R440", "- R533", "RR399" (typo), "R 1,462.00"
      const ms=[...line.matchAll(/R+\s*(\d[\d\s]*(?:[.,]\d{1,2})?)/gi)];
      let price=null, label=line;
      if(ms.length){
        const m=ms[ms.length-1];
        price=normPrice(m[1]);
        label=line.slice(0,m.index).replace(/[-–—:=\s]+$/,"").trim();
      } else {
        // "132mm - 440" (no R)
        const m=line.match(/^(.*?)[-–—:=]\s*(\d[\d\s]*(?:[.,]\d{1,2})?)\s*$/);
        if(m){ price=normPrice(m[2]); label=m[1].trim(); }
      }
      if(price!=null&&price>0){
        if(!cur){ cur={header:"",options:[]}; gs.push(cur); }
        cur.options.push({label,price,partNo:extractPartNo(label)||extractPartNo(cur.header)});
      } else {
        cur={header:line.replace(/[:\-–—]+$/,"").trim(),options:[]};
        gs.push(cur);
      }
    }
    return gs.filter(g=>g.options.length>0);
  };

  const runParse=()=>{
    const gs=parseSupplierText(text);
    if(gs.length===0){ alert("No prices found in the pasted text. Expected lines like:\n132mm - R440"); return; }
    // One-to-one greedy assignment: each supplier group goes to its best-scoring
    // part, so a part with no real match (e.g. supplier said N/A) stays unmatched
    // instead of stealing a weaker group.
    const pairs=[];
    parts.forEach((p,pi)=>{
      const pt=toks(p);
      gs.forEach((g,gi)=>{ const s=score(pt,toks(g.header)); if(s>=1) pairs.push({pi,gi,s}); });
    });
    pairs.sort((a,b)=>b.s-a.s);
    const ms=parts.map(()=>-1); const usedG=new Set();
    for(const {pi,gi} of pairs){
      if(ms[pi]!==-1||usedG.has(gi)) continue;
      ms[pi]=gi; usedG.add(gi);
    }
    // Pre-select when the matched group has exactly one option
    const pre={};
    ms.forEach((gi,idx)=>{ if(gi>=0&&gs[gi].options.length===1) pre[idx]={...gs[gi].options[0]}; });
    setGroups(gs); setMatches(ms); setSel(pre); setStage("review");
  };

  const allOptions=groups.flatMap((g,gi)=>g.options.map(o=>({...o,gi,full:`${g.header?g.header+" · ":""}${o.label?o.label+" — ":""}R${o.price}`})));
  const chosenCount=Object.keys(sel).length;

  return (
    <Overlay onClose={onClose} wide>
      <MHead title="📋 Paste Supplier Reply" onClose={onClose}/>
      {stage==="paste"?(
        <div>
          <div style={{fontSize:12,color:"var(--text3)",marginBottom:8,lineHeight:1.5}}>
            Paste the supplier's WhatsApp message below. Lines like <code style={{fontSize:11}}>132mm - R440</code> become
            price options — you'll pick the right one for each part.
          </div>
          <textarea className="inp" autoFocus value={text} onChange={e=>setText(e.target.value)}
            placeholder={"Front b.pads\n132mm - R440\n138mm - R399\n\nFront discs\n(×2) 282mm - R1462"}
            style={{width:"100%",minHeight:220,fontSize:13,fontFamily:"DM Mono,monospace",resize:"vertical",marginBottom:12}}/>
          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" style={{flex:2}} onClick={runParse} disabled={!text.trim()}>🔍 Read Prices</button>
          </div>
        </div>
      ):(
        <div>
          <div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>
            Tap the correct option for each part — supplier replies often list several sizes/variants.
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:14,maxHeight:380,overflowY:"auto"}}>
            {parts.map((p,idx)=>{
              const gi=matches[idx];
              const g=gi>=0?groups[gi]:null;
              const chosen=sel[idx];
              return (
                <div key={idx} style={{border:"1px solid var(--border)",borderRadius:10,padding:"10px 12px",background:chosen?"rgba(52,211,153,.05)":"var(--surface2)"}}>
                  <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap"}}>
                    <span style={{fontWeight:700,fontSize:13,flex:1,minWidth:120}}>{p}</span>
                    {g&&g.header&&<span style={{fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",borderRadius:99,padding:"2px 8px"}}>matched: {g.header}</span>}
                    {chosen&&(
                      <span style={{display:"flex",alignItems:"center",gap:4}}>
                        <input className="inp" type="number" min="0" step="0.01" value={chosen.price}
                          onChange={e=>setSel(prev=>({...prev,[idx]:{...prev[idx],price:e.target.value}}))}
                          style={{width:90,textAlign:"right",padding:"3px 8px",fontSize:13,fontWeight:700,color:"var(--green)"}}/>
                        <button onClick={()=>setSel(prev=>{const n={...prev};delete n[idx];return n;})}
                          style={{background:"none",border:"none",color:"var(--text3)",cursor:"pointer",fontSize:15,padding:0}} title="Clear">✕</button>
                      </span>
                    )}
                  </div>
                  {g&&g.options.length>0&&(
                    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:6}}>
                      {g.options.map((o,oi)=>{
                        const active=chosen&&+chosen.price===+o.price&&chosen.label===o.label;
                        return (
                          <button key={oi} onClick={()=>setSel(prev=>({...prev,[idx]:{...o}}))}
                            style={{fontSize:12,fontWeight:700,padding:"5px 12px",borderRadius:99,cursor:"pointer",
                              border:`1.5px solid ${active?"var(--green)":"var(--border)"}`,
                              background:active?"rgba(52,211,153,.15)":"var(--surface)",
                              color:active?"var(--green)":"var(--text)"}}>
                            {o.label?`${o.label} · `:""}R{(+o.price).toLocaleString()}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {allOptions.length>0&&(
                    <select className="inp" value="" style={{fontSize:11,padding:"3px 6px",width:"100%",color:"var(--text3)"}}
                      onChange={e=>{ const o=allOptions[+e.target.value]; if(o) setSel(prev=>({...prev,[idx]:{label:o.label,price:o.price,partNo:o.partNo}})); }}>
                      <option value="">{g?"— or pick a different option —":"— pick an option —"}</option>
                      {allOptions.map((o,oi)=><option key={oi} value={oi}>{o.full}</option>)}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setStage("paste")}>↩ Back</button>
            <button className="btn btn-primary" style={{flex:2}} disabled={chosenCount===0}
              onClick={()=>onApply(Object.entries(sel).filter(([,o])=>+o.price>0).map(([i,o])=>({partIdx:+i,price:+o.price,partNo:o.partNo||""})))}>
              ✅ Apply {chosenCount} Price{chosenCount!==1?"s":""}
            </button>
          </div>
        </div>
      )}
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// WORK GROUPS — group job items by piece of work (e.g. "Service", "Timing", "Cooling")
// so each can be checked off and subtotalled. Stored per item in work_group / group_done.
// ═══════════════════════════════════════════════════════════════
function WorkGroupsModal({items, onApply, onClose}) {
  const names = [...new Set(items.map(i=>(i.work_group||"").trim()).filter(Boolean))];
  const [target, setTarget] = useState(names[0]||"__new__");
  const [name, setName]     = useState(names[0]||"");
  const [picked, setPicked] = useState(()=>new Set(names[0]?items.filter(i=>(i.work_group||"").trim()===names[0]).map(i=>i.id):[]));
  const [err, setErr]       = useState("");
  const [busy, setBusy]     = useState(false);

  const pickTarget = (v) => {
    setTarget(v); setErr("");
    if (v==="__new__") { setName(""); setPicked(new Set()); }
    else { setName(v); setPicked(new Set(items.filter(i=>(i.work_group||"").trim()===v).map(i=>i.id))); }
  };
  const toggle = id => setPicked(p=>{ const n=new Set(p); n.has(id)?n.delete(id):n.add(id); return n; });

  const save = async () => {
    const nm = name.trim();
    if (!nm) { setErr("Give the group a name first."); return; }
    const changes = [];
    items.forEach(i=>{
      const cur = (i.work_group||"").trim();
      const inTarget = target!=="__new__" && cur===target;
      if (picked.has(i.id)) { if (cur!==nm) changes.push({id:i.id, work_group:nm, group_done:false}); else if (nm!==target&&inTarget) changes.push({id:i.id, work_group:nm}); }
      else if (inTarget) changes.push({id:i.id, work_group:null, group_done:false});
    });
    // Anyone joining/leaving a group re-opens it (new work was added), so reset its done tick
    if (changes.some(c=>c.work_group===nm)) items.filter(i=>(i.work_group||"").trim()===nm && !changes.some(c=>c.id===i.id)).forEach(i=>changes.push({id:i.id, group_done:false}));
    if (changes.length===0) { onClose(); return; }
    setBusy(true);
    try { await onApply(changes); onClose(); }
    catch(e) { setErr(e.message||"Save failed"); setBusy(false); }
  };
  const ungroupAll = async () => {
    setBusy(true);
    try { await onApply(items.filter(i=>(i.work_group||"").trim()===target).map(i=>({id:i.id, work_group:null, group_done:false}))); onClose(); }
    catch(e) { setErr(e.message||"Save failed"); setBusy(false); }
  };

  return (
    <Overlay onClose={onClose} wide>
      <MHead title="🗂 Work Groups" onClose={onClose}/>
      <div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>
        Group items by piece of work (e.g. Service, Timing, Cooling). Each group gets its own subtotal and a ✅ done tick.
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
        <div>
          <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:4}}>Group</div>
          <select className="inp" value={target} onChange={e=>pickTarget(e.target.value)}>
            {names.map(n=><option key={n} value={n}>{n}</option>)}
            <option value="__new__">➕ New group…</option>
          </select>
        </div>
        <div>
          <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:4}}>{target==="__new__"?"New group name":"Name (edit to rename)"}</div>
          <input className="inp" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Timing chain"/>
        </div>
      </div>
      <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:6}}>Items in this group ({picked.size})</div>
      <div style={{border:"1px solid var(--border)",borderRadius:10,maxHeight:340,overflowY:"auto",marginBottom:10}}>
        {items.map(i=>{
          const cur=(i.work_group||"").trim();
          return (
            <label key={i.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderBottom:"1px solid var(--border)",cursor:"pointer",background:picked.has(i.id)?"rgba(157,23,77,.12)":"transparent"}}>
              <input type="checkbox" checked={picked.has(i.id)} onChange={()=>toggle(i.id)} style={{width:16,height:16,flexShrink:0}}/>
              <span style={{flex:1,minWidth:0,fontSize:13,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{i.type==="labour"?"👷":"🔩"} {i.description}</span>
              {cur&&cur!==target&&<span style={{fontSize:10,color:"var(--text3)",background:"var(--surface2)",borderRadius:99,padding:"1px 8px",flexShrink:0}}>in: {cur}</span>}
            </label>
          );
        })}
      </div>
      {err&&<div style={{color:"var(--red)",fontSize:12,marginBottom:8}}>{err}</div>}
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose} disabled={busy}>Cancel</button>
        {target!=="__new__"&&<button className="btn btn-ghost" style={{flex:1,color:"var(--red)"}} onClick={ungroupAll} disabled={busy}>Ungroup all</button>}
        <button className="btn btn-primary" style={{flex:2}} onClick={save} disabled={busy}>{busy?"Saving...":"💾 Save group"}</button>
      </div>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUPPLIER QUOTE MODAL — enter prices received from a supplier
// ═══════════════════════════════════════════════════════════════
function SupplierQuoteModal({request, existingQuote, settings={}, priceOnly=false, jobItems=null, recordPartNo=false, onSave, onDelete=null, onClose}) {
  const vatRate = +(settings?.tax_rate||0) / 100;
  const parts = (() => { try { return JSON.parse(request.parts_list||"[]"); } catch { return []; } })();
  // Build name→sku map from items_json (present on generated-link and new manual-send requests)
  const reqSkuMap = (() => {
    const items = (() => { try { return JSON.parse(request.items_json||"[]"); } catch { return []; } })();
    const m = {};
    items.forEach(it => { const k=(it.label||it.description||"").toLowerCase().trim(); if(k) m[k]=it.sku||""; });
    return m;
  })();
  const [prices, setPrices] = useState(() => {
    // Return Quote: list ALL current part rows of the job (not the snapshot taken when the
    // request was sent), so parts added later can be priced and removed parts disappear.
    // Prices already entered for this supplier are carried over (matched by SKU, else name).
    if (priceOnly && jobItems) {
      let saved = [];
      try { saved = JSON.parse(existingQuote?.line_items||"[]"); } catch {}
      return jobItems
        .filter(i => i.type !== "labour" && (i.description||"").trim())
        .map(i => {
          const name = i.description.trim();
          const sku  = (i.part_sku||"").trim();
          const old  = saved.find(l => sku && (l.sku||"").trim()===sku)
                    || saved.find(l => (l.name||"").toLowerCase().trim()===name.toLowerCase());
          return {...(old||{}), name, price: old?.price??"", available: old?.available??"", sku: sku||old?.sku||reqSkuMap[name.toLowerCase()]||""};
        });
    }
    if (existingQuote?.line_items) {
      try {
        const lines = JSON.parse(existingQuote.line_items);
        // Back-fill sku if saved line is missing it
        return lines.map(l => ({...l, sku: l.sku||reqSkuMap[(l.name||"").toLowerCase().trim()]||""}));
      } catch {}
    }
    return parts.map(p => ({name: p, price: "", available: "", sku: reqSkuMap[p.toLowerCase().trim()]||""}));
  });
  const [vatExcluded, setVatExcluded] = useState(existingQuote?.vat_excluded??(request.supplier_vat_inclusive===false));
  const [notes,     setNotes]     = useState(existingQuote?.notes||"");
  const [quoteRef,  setQuoteRef]  = useState(existingQuote?.quote_ref||"");
  const [saving,    setSaving]    = useState(false);
  const [showOcr,   setShowOcr]   = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting,   setDeleting]   = useState(false);

  const onOcrApply = (mapped) => {
    setPrices(prev => {
      const next = [...prev];
      mapped.forEach(row => {
        if(row.partIdx >= 0 && row.partIdx < next.length) {
          next[row.partIdx] = {...next[row.partIdx], price: String(row.price),
            // part # only for suppliers that record them; unrecognised → keep whatever is already there
            ...(recordPartNo&&row.partNo?{supplier_part_no:row.partNo}:{})};
        }
      });
      return next;
    });
    setShowOcr(false);
  };

  const setLine = (idx, field, val) =>
    setPrices(p => p.map((r,i) => i===idx ? {...r,[field]:val} : r));

  // Raw sum of entered prices
  const rawTotal = prices.reduce((s,r) => s + (+r.price||0), 0);
  // If supplier gave ex-VAT prices, add VAT to get incl-VAT total
  const vatIncTotal = vatExcluded && vatRate > 0 ? rawTotal * (1 + vatRate) : rawTotal;
  const vatAmount   = vatIncTotal - rawTotal;

  // Per-line VAT-inclusive price for display
  const inclPrice = (p) => {
    const v = +p||0;
    return vatExcluded && vatRate > 0 ? v * (1 + vatRate) : v;
  };

  const C = curSym(settings?.currency||getSettings().currency);
  const fmt = v => `${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;

  // Supplier part # column — only for suppliers flagged "record part numbers" (e.g. CS Auto Spares)
  const showPartNo = recordPartNo;
  const gridCols = priceOnly
    ? (showPartNo?"1fr 150px 120px":"1fr 120px")
    : `1fr${showPartNo?" 150px":""} 110px${vatExcluded&&vatRate>0?" 100px":""} 100px`;

  const handleSave = async () => {
    setSaving(true);
    // Save each line with vat_incl_price so the reference panel shows the real cost
    const savedLines = prices.map(r => ({
      ...r,
      vat_incl_price: inclPrice(r.price),
      price_ex_vat: +(r.price||0) > 0 ? (vatExcluded||vatRate<=0 ? +r.price : +(+r.price/(1+vatRate)).toFixed(2)) : 0,
    }));
    try {
      await onSave({
        ...(existingQuote?.id ? {id: existingQuote.id} : {}),
        request_id:    request.id,
        job_id:        request.job_id,
        vehicle_reg:   request.vehicle_reg||"",
        supplier_id:   request.supplier_id||null,
        supplier_name: request.supplier_name||"",
        line_items:    JSON.stringify(savedLines),
        total:         vatIncTotal,
        vat_excluded:  vatExcluded,
        quote_ref:     quoteRef.trim()||null,
        notes:         notes.trim()||null,
      });
      onClose();
    } catch(e) { alert("Save failed: "+e.message); }
    finally { setSaving(false); }
  };

  return (
    <Overlay onClose={onClose} wide>
      <MHead title={priceOnly?"↩️ Return Quote":"💰 Enter Supplier Quote"} onClose={onClose}/>

      {/* Supplier + vehicle banner */}
      <div style={{background:"var(--surface2)",borderRadius:10,padding:"10px 14px",marginBottom:14,display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontWeight:700,fontSize:13,color:"#25D366"}}>{request.via_group?"👥":"📲"} {request.supplier_name||request.supplier_phone||"Unknown supplier"}</div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:1}}>🚗 {request.vehicle_reg||"—"} · Job {request.job_id}</div>
        </div>
      </div>

      {/* VAT toggle */}
      <label style={{display:"flex",alignItems:"center",gap:10,marginBottom:14,padding:"9px 14px",background:"var(--surface2)",borderRadius:10,cursor:"pointer",border:"1px solid var(--border)"}}>
        <input type="checkbox" checked={!vatExcluded} onChange={e=>setVatExcluded(!e.target.checked)}
          style={{width:16,height:16,accentColor:"var(--accent)",cursor:"pointer",flexShrink:0}}/>
        <div style={{flex:1}}>
          <div style={{fontSize:13,fontWeight:700}}>Prices include VAT</div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:1}}>
            {vatExcluded
              ? vatRate>0
                ? `Prices are ex-VAT — VAT (${settings.tax_rate}%) will be added to totals`
                : "Prices are ex-VAT — no VAT rate configured in Workshop Settings"
              : "Prices already include VAT — no VAT will be added"}
          </div>
        </div>
      </label>

      {/* Line items — one row per part */}
      <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:8}}>
        Parts &amp; Prices
      </div>
      <div style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden",marginBottom:14}}>
        {/* Header */}
        <div style={{display:"grid",gridTemplateColumns:gridCols,gap:8,padding:"7px 12px",background:"var(--surface2)",borderBottom:"1px solid var(--border)"}}>
          <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase"}}>Part</div>
          {showPartNo&&<div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase"}}>Supplier Part #</div>}
          <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",textAlign:"right"}}>
            {priceOnly?"Price":vatExcluded?"Ex-VAT":"Price"}
          </div>
          {!priceOnly&&vatExcluded&&vatRate>0&&<div style={{fontSize:10,fontWeight:700,color:"#f59e0b",textTransform:"uppercase",textAlign:"right"}}>Incl. VAT</div>}
          {!priceOnly&&<div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase"}}>Available</div>}
        </div>
        {prices.map((row,idx) => (
          <div key={idx} style={{display:"grid",gridTemplateColumns:gridCols,gap:8,padding:"8px 12px",borderBottom:idx<prices.length-1?"1px solid var(--border)":"none",alignItems:"center"}}>
            <div style={{minWidth:0}}>
              <div style={{fontSize:13,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",
                textDecoration:row.available==="No stock"?"line-through":"none",color:row.available==="No stock"?"var(--text3)":"inherit"}}>{row.name}</div>
              {priceOnly&&(
                <button type="button" onClick={()=>setPrices(p=>p.map((r,i)=>i!==idx?r:r.available==="No stock"?{...r,available:""}:{...r,available:"No stock",price:""}))}
                  style={{marginTop:3,padding:"2px 8px",fontSize:11,fontWeight:700,borderRadius:99,cursor:"pointer",
                    border:`1px solid ${row.available==="No stock"?"var(--red)":"var(--border)"}`,
                    background:row.available==="No stock"?"rgba(248,113,113,.15)":"transparent",
                    color:row.available==="No stock"?"var(--red)":"var(--text3)"}}>
                  {row.available==="No stock"?"🚫 No stock — tap to undo":"🚫 No stock"}
                </button>
              )}
            </div>
            {showPartNo&&<input className="inp" value={row.supplier_part_no||""} onChange={e=>setLine(idx,"supplier_part_no",e.target.value)}
              placeholder="Part #" style={{padding:"4px 8px",fontSize:12,fontFamily:"monospace"}}/>}
            <input className="inp" type="number" min="0" step="0.01"
              value={row.price} onChange={e=>setLine(idx,"price",e.target.value)}
              placeholder={row.available==="No stock"?"No stock":"0.00"}
              disabled={row.available==="No stock"}
              style={{textAlign:"right",padding:"4px 8px",fontSize:13,fontWeight:700}}/>
            {!priceOnly&&vatExcluded&&vatRate>0&&(
              <div style={{textAlign:"right",fontSize:12,fontWeight:700,color:"#f59e0b",fontFamily:"Rajdhani,sans-serif"}}>
                {+row.price>0?inclPrice(row.price).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}):"—"}
              </div>
            )}
            {!priceOnly&&<input className="inp"
              value={row.available} onChange={e=>setLine(idx,"available",e.target.value)}
              placeholder="In stock"
              style={{padding:"4px 8px",fontSize:12}}/>}
          </div>
        ))}
        {/* Total row */}
        <div style={{display:"grid",gridTemplateColumns:gridCols,gap:8,padding:"9px 12px",background:"var(--surface2)",borderTop:"1px solid var(--border)"}}>
          <div style={{fontSize:13,fontWeight:700,color:"var(--text2)"}}>
            {vatExcluded&&vatRate>0?"Subtotal (ex-VAT)":"Total"}
          </div>
          {showPartNo&&<div/>}
          <div style={{fontSize:14,fontWeight:800,color:vatExcluded&&vatRate>0?"var(--text2)":"var(--accent)",textAlign:"right",fontFamily:"Rajdhani,sans-serif"}}>
            {rawTotal.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}
          </div>
          {!priceOnly&&vatExcluded&&vatRate>0&&(
            <div style={{fontSize:14,fontWeight:800,color:"#f59e0b",textAlign:"right",fontFamily:"Rajdhani,sans-serif"}}>
              {vatIncTotal.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}
            </div>
          )}
          {!priceOnly&&<div/>}
        </div>
        {/* VAT breakdown row */}
        {vatExcluded&&vatRate>0&&rawTotal>0&&(
          <div style={{display:"flex",justifyContent:"flex-end",gap:8,padding:"5px 12px 8px",background:"var(--surface2)"}}>
            <span style={{fontSize:11,color:"var(--text3)"}}>VAT ({settings.tax_rate}%): </span>
            <span style={{fontSize:11,fontWeight:700,color:"#f59e0b",fontFamily:"Rajdhani,sans-serif"}}>
              + {vatAmount.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}
            </span>
          </div>
        )}
      </div>

      <div style={{display:"grid",gridTemplateColumns:priceOnly?"1fr":"1fr 1fr",gap:8,marginBottom:8}}>
        <FD><FL label="Supplier Quote Ref # (Doc Nr)"/><input className="inp" value={quoteRef} onChange={e=>setQuoteRef(e.target.value)} placeholder="e.g. Q100814"/></FD>
        {!priceOnly&&<FD><FL label="Notes (optional)"/><input className="inp" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="ETA, conditions…"/></FD>}
      </div>

      <div style={{display:"flex",gap:10,marginTop:4,flexWrap:"wrap"}}>
        <button className="btn btn-ghost" style={{flex:1,minWidth:90}} onClick={onClose}>Cancel</button>
        <button className="btn btn-ghost" style={{flex:1,minWidth:110}} onClick={()=>setShowOcr(true)} title="Read prices from a screenshot">
          📷 Scan Image
        </button>
        <button className="btn btn-ghost" style={{flex:1,minWidth:110}} onClick={()=>setShowPaste(true)} title="Paste the supplier's WhatsApp reply and pick prices">
          📋 Paste Text
        </button>
        <button className="btn btn-primary" style={{flex:2,minWidth:160}} onClick={handleSave} disabled={saving}>
          {saving?"Saving...":priceOnly?"↩️ Save Return Quote":"💾 Save Quote"}
        </button>
      </div>

      {onDelete&&(
        <div style={{marginTop:18,paddingTop:12,borderTop:"1px solid var(--border)"}}>
          {!confirmDel?(
            <button type="button" className="btn btn-ghost btn-sm" style={{color:"var(--red)",width:"100%"}} onClick={()=>setConfirmDel(true)}>
              🗑️ Delete this inquiry &amp; reply
            </button>
          ):(
            <div style={{border:"1px solid var(--red)",borderRadius:10,padding:"10px 12px",background:"rgba(248,113,113,.08)"}}>
              <div style={{fontSize:12,fontWeight:700,color:"var(--red)",marginBottom:4}}>Delete the inquiry to {request.supplier_name||"this supplier"} and all prices saved on it?</div>
              <div style={{fontSize:11,color:"var(--text3)",marginBottom:8}}>Costs already applied to the job's parts stay as they are. This cannot be undone.</div>
              <div style={{display:"flex",gap:8}}>
                <button type="button" className="btn btn-ghost btn-sm" style={{flex:1}} disabled={deleting} onClick={()=>setConfirmDel(false)}>Keep it</button>
                <button type="button" className="btn btn-sm" style={{flex:1,background:"var(--red)",color:"#fff",border:"none",fontWeight:700}} disabled={deleting}
                  onClick={async()=>{ setDeleting(true); try{ await onDelete(); }catch(e){ setDeleting(false); setConfirmDel(false); alert("Delete failed: "+e.message); } }}>
                  {deleting?"Deleting…":"Yes, delete"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {showOcr&&(
        <OcrQuoteModal
          parts={prices.map(r=>r.name)}
          onApply={onOcrApply}
          onClose={()=>setShowOcr(false)}
        />
      )}

      {showPaste&&(
        <PasteQuoteTextModal
          parts={prices.map(r=>r.name)}
          onApply={(mapped)=>{ onOcrApply(mapped); setShowPaste(false); }}
          onClose={()=>setShowPaste(false)}
        />
      )}
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUPPLIER SEND MODAL
// ═══════════════════════════════════════════════════════════════
// Generate a short SKU from a part name: "Air Filter" → "ws-af-m01" style
const makePartSku = (name) => {
  const abbr = name.trim().split(/\s+/).map(w=>w[0]||"").join("").toLowerCase().slice(0,4);
  const rand = Math.random().toString(36).slice(2,5);
  return `ws-${abbr}-${rand}`;
};

// Copies a quotation-check question to the clipboard and opens Gemini (the user pastes it there).
// Nothing is sent from the app, and the customer's name, phone, reg and the shop's cost prices are left out.
async function askGeminiToCheckQuote({job,rows,total,discount,settings}){
  const C=curSym(settings?.currency||getSettings().currency);
  const fmt=v=>`${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  // Group like the quotation does: by category (part_type), labour/other rows without one go last
  const groups=[];
  rows.forEach(i=>{
    const name=(i.part_type||"").trim()||(i.type==="part"?"Parts":"Labour / other");
    let g=groups.find(x=>x.name===name); if(!g){ g={name,rows:[]}; groups.push(g); }
    g.rows.push(i);
  });
  const lines=groups.map(g=>`${g.name} (${g.rows.length} item${g.rows.length!==1?"s":""}), subtotal ${fmt(g.rows.reduce((s,i)=>s+(+i.total||0),0))}:\n`+
    g.rows.map(i=>`  - ${i.description||"(no description)"} — qty ${i.qty||1} × ${fmt(i.unit_price)} = ${fmt(i.total)}`).join("\n")).join("\n");
  const car=[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")||"(not stated)";
  const text=
`Please check this car repair quotation.${settings?.country?` Prices are in ${settings?.country} (${C}).`:""}
1. Check the quantities, category subtotals and the total add up (no item short on the quotation).
2. Tell me which items look overcharged or too cheap, and which look unnecessary for the complaint.
3. Tell me what may be missing or short for this repair (for example parts that are normally replaced together, gaskets, seals, oil, coolant, labour, alignment, diagnosis time).
4. Then give me a clear list titled "Items I should add to the quotation": for each one write the item name, quantity, why it is needed, and an estimated price${C?` in ${C}`:""}, so I can add it straight onto the quotation.
Answer with a short summary and bullet points.

Vehicle: ${car}${job.mileage?`, ${job.mileage} km`:""}
Complaint / work requested: ${job.complaint||"(not stated)"}

Quotation items:
${lines}
${+discount>0?`Discount: -${fmt(discount)}\n`:""}Total: ${fmt(total)}`;
  let copied=false;
  try{ await navigator.clipboard.writeText(text); copied=true; }catch{ /* clipboard blocked — shown below instead */ }
  // A fixed window name makes the browser reuse (and reload) the same Gemini tab instead of piling up
  // new ones — the nearest a website gets to "close Gemini and open it again". (noopener would force a
  // brand-new tab every time, so the link to this page is cut after opening instead.)
  const gem=window.open("https://share.gemini.google/kb7u5KD9kQJr","gemini_quote_check");
  try{ if(gem) gem.opener=null; }catch{ /* cross-origin, ignore */ }
  if(copied) alert("📋 Quotation copied. Paste it into Gemini."); else window.prompt("Copy this text, then paste it into Gemini:",text);
}

// Quick quantity picks for the Send to Supplier parts list — includes common
// engine cylinder counts (3/4/6/8) since spark plugs, injectors, coils etc.
// are usually needed "one per cylinder". current is folded in too, in case a
// qty saved some other way (e.g. from the admin item editor) isn't one of these.
// Pull a cylinder count out of free text like "3.0 V6", "W12", "I4 turbo", "6 cyl".
// Returns 0 when nothing explicit is found (never guesses from displacement).
const guessCylinders = (...texts) => {
  const s = texts.filter(Boolean).join(" ").toUpperCase();
  let m = s.match(/\b[VW]-?\s?(6|8|10|12|16)\b/)
       || s.match(/\b[ILHRF]-?(3|4|5|6)\b/)
       || s.match(/\b(3|4|5|6|8|10|12|16)[\s-]?CYL/);
  return m ? +m[1] : 0;
};

// Cylinder count from the engine number printed on the licence disc. Only makes
// whose engine number STARTS with the engine code are covered (BMW/MINI numbers
// are plain serials — nothing to read there). Unknown → 0.
const ENGINE_PREFIX_CYL = {
  TOYOTA: { 3:["1KR"], 4:["1ZR","2ZR","3ZR","1NR","2NR","8NR","1NZ","2NZ","1ND","2AD","1AD","2AR","8AR","1GD","2GD","1KD","2KD","1TR","2TR","1ZZ","2ZZ","3SZ","1SZ","K3"], 6:["1GR","2GR","3GR","4GR","1MZ","2GR"], 8:["1UR","3UR","2UZ","1UZ","1VD"] },
  LEXUS:  { 4:["8AR","2AR","8NR"], 6:["2GR","3GR","4GR","1GR","2GR"], 8:["1UR","3UR","2UZ"] },
  HONDA:  { 4:["R18","R20","L12","L13","L15","L16","K20","K24","N22","L15"], 6:["J35","J30"] },
  NISSAN: { 3:["HR10","HR12","B4D"], 4:["HR15","HR16","QR","MR","R9M","YD","K9K","MRA"], 6:["VQ","VG"], 8:["VK"] },
  SUZUKI: { 3:["K10"], 4:["K12","K14","K15","M13","M15"] },
  KIA:    { 3:["G3L"], 4:["G4F","G4L","G4N","G4K","D4F","D4H"] },
  HYUNDAI:{ 3:["G3L"], 4:["G4F","G4L","G4N","G4K","D4F","D4H"] },
  MAZDA:  { 4:["PY","PE","P5","SH","ZY","Z6","LF"] },
  VOLVO:  { 4:["B42","D42","B4","D4"], 5:["B52","D52","D5"], 6:["B62","B6"] },
};
// Mercedes: first 3 digits of the 14-digit number are the engine family.
const MERC_FAMILY_CYL = { 111:4,112:6,113:8,156:8,157:8,260:4,264:4,266:4,270:4,271:4,272:6,273:8,274:4,276:6,278:8,279:12,282:4,607:4,611:4,612:5,613:6,626:4,640:4,642:6,646:4,651:4,654:4,656:6 };
const engineMake = (make) => {
  const m = (make||"").toUpperCase();
  if (m.includes("MERC")) return "MERCEDES";
  for (const k of Object.keys(ENGINE_PREFIX_CYL)) if (m.includes(k)) return k;
  return m;
};
const cylFromEngineNo = (make, engineNo) => {
  const mk = engineMake(make);
  const en = (engineNo||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
  if (!en) return 0;
  if (mk === "MERCEDES") return /^\d{12,}/.test(en) ? (MERC_FAMILY_CYL[+en.slice(0,3)]||0) : 0;
  const t = ENGINE_PREFIX_CYL[mk];
  if (!t) return 0;
  for (const [n, prefixes] of Object.entries(t)) if (prefixes.some(p => en.startsWith(p))) return +n;
  return 0;
};
// Learned: other vehicles of the same make whose engine number starts the same
// and whose cylinder count was already chosen by hand — used when no rule matches.
// Engine-oil part? (viscosity grade in the name, e.g. "5W30"; filters excluded)
const isOilPart = (name) => /(?<!\d)\d{1,2}\s?W[-\s]?\d{1,2}(?!\d)/i.test(name||"") && !/filter/i.test(name||"");
// Oil capacity (litres, with filter) by engine-number prefix — only engines
// I'm confident about; anything else is remembered per vehicle after the
// first manual entry. Longest prefix wins.
const ENGINE_OIL_L = {
  TOYOTA: { "1NZ":3.7, "2NZ":3.7, "1NR":3.7, "1ZR":4.2, "2ZR":4.2, "3ZR":4.2, "1ZZ":4.2, "2TR":5.7, "1GR":5.7, "2GR":6.1 },
};
const oilFromEngineNo = (make, engineNo) => {
  const t = ENGINE_OIL_L[engineMake(make)];
  const en = (engineNo||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
  if (!t || !en) return 0;
  const hit = Object.keys(t).filter(k=>en.startsWith(k)).sort((a,b)=>b.length-a.length)[0];
  return hit ? t[hit] : 0;
};
const learnedCylinders = (make, engineNo, wsVehicles=[], selfId=null, field="cylinders") => {
  const mk = engineMake(make);
  if (mk==="BMW" || mk==="MINI") return 0; // serial numbers, a shared prefix means nothing
  const en = (engineNo||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
  const key = mk==="MERCEDES" ? en.slice(0,3) : en.slice(0,4);
  if (key.length < 3) return 0;
  const found = new Set();
  wsVehicles.forEach(v=>{
    if (v.id===selfId || !(+v[field]>0) || engineMake(v.make)!==mk) return;
    const o = (v.engine_no||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
    if (o.slice(0,key.length)===key) found.add(+v[field]);
  });
  return found.size===1 ? [...found][0] : 0;
};

// Learned oil litres by make + model (+ same engine size if known): another workshop
// vehicle of the same model already had its litres entered by hand. Only used when
// every match agrees.
const learnedOilByModel = (make, model, engineNo, wsVehicles=[], selfId=null) => {
  const mk = engineMake(make);
  const md = (model||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
  if (!mk || md.length < 2) return 0;
  const found = new Set();
  wsVehicles.forEach(v=>{
    if (v.id===selfId || !(+v.oil_litres>0) || engineMake(v.make)!==mk) return;
    const vm = (v.model||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
    if (vm===md) found.add(+v.oil_litres);
  });
  return found.size===1 ? [...found][0] : 0;
};

const SUPPLIER_QTY_OPTIONS = [1,2,3,4,5,6,7,8,10,12];
const qtyOptionsFor = (current) => {
  const c = +current || 1;
  return SUPPLIER_QTY_OPTIONS.includes(c) ? SUPPLIER_QTY_OPTIONS : [...SUPPLIER_QTY_OPTIONS, c].sort((a,b)=>a-b);
};

function SupplierSendModal({job, items, wsStock=[], wsSuppliers=[], wsVehicles=[], vehicles=[], settings, history=[], quotes=[], sqReplies=[], onLogSend, onDeleteSend, onSaveQuote, onSaveItem, onDeleteItem, onSaveWsStock, onSaveWsSupplier, onGenerateLink, onCreatePO, onClose}) {
  const shopName = settings?.shop_name || "Workshop";

  // Job items — parts only, pre-ticked (labour items excluded from supplier requests)
  const jobItemIds = items.filter(i => i.description?.trim() && i.type !== "labour").map(i => i.id);
  const [selected,    setSelected]    = useState(jobItemIds);
  // Extra parts typed manually  { id, label, sku }
  const [extraParts,  setExtraParts]  = useState([]);
  const [generatedLink, setGeneratedLink] = useState("");
  const [linkCopied,    setLinkCopied]   = useState(false);
  const [generatingLink,setGeneratingLink]=useState(false);
  const [extraInput,  setExtraInput]  = useState("");
  const [extraQty,    setExtraQty]    = useState(1);
  // A stock match picked from the autocomplete that's flagged qty_per_cylinder
  // (spark plugs, injectors, coils…) — same flag the admin's Add Part screen
  // already uses. Cleared to "" instead of defaulting to 1 so it can't be added
  // without a deliberate qty choice, matching that screen's behaviour.
  const [pendingMatch,setPendingMatch] = useState(null);

  const [supplierId,  setSupplierId]  = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [customNote,  setCustomNote]  = useState("");
  const [copied,      setCopied]      = useState(false);
  const [typeFilter,  setTypeFilter]  = useState("");
  const [quoteTarget, setQuoteTarget] = useState(null); // { request, existingQuote }
  const [localReplies,setLocalReplies]= useState(sqReplies);
  const [refreshing,  setRefreshing]  = useState(false);
  // New supplier inline form + fresh supplier list from DB
  const [addingSup,   setAddingSup]   = useState(false);
  const [supName,     setSupName]     = useState("");
  const [supPhone,    setSupPhone]    = useState("");
  const [supType,     setSupType]     = useState("");
  const [supSaving,   setSupSaving]   = useState(false);
  const [freshSups,   setFreshSups]   = useState(null);
  // After a quick-add, open the full Supplier edit page so brands/other details get set properly
  // instead of duplicating that picker in this compact form.
  const [editingNewSupplier, setEditingNewSupplier] = useState(null);

  // Auto-refresh suppliers from DB on open — catches suppliers added on other
  // devices or moments ago elsewhere in the app
  useEffect(()=>{
    let dead=false;
    api.fresh("workshop_suppliers",`select=*&order=name.asc${job?.workshop_id?`&workshop_id=eq.${job.workshop_id}`:""}`)
      .then(d=>{ if(!dead&&Array.isArray(d)) setFreshSups(d); })
      .catch(()=>{});
    return ()=>{dead=true;};
  },[job?.workshop_id]);

  // Union of prop list and fresh DB list (prop also grows when a supplier is added here)
  const supplierList=(()=>{
    if(!freshSups) return wsSuppliers;
    const m=new Map();
    [...freshSups,...wsSuppliers].forEach(s=>m.set(String(s.id),s));
    // One option per supplier: records with the same name (ignoring case/spacing/punctuation) collapse,
    // keeping the one that has a short name / part-number switch set so the right profile is used.
    const byName=new Map();
    [...m.values()].forEach(s=>{
      const k=(s.name||"").toLowerCase().replace(/[^a-z0-9]+/g,"")||String(s.id);
      const cur=byName.get(k);
      const rank=x=>(x.record_part_no?2:0)+(x.short_name?1:0);
      if(!cur||rank(s)>rank(cur)) byName.set(k,s);
    });
    return [...byName.values()].sort((a,b)=>(a.name||"").localeCompare(b.name||""));
  })();

  const handleAddSupplier=async()=>{
    if(!supName.trim()){alert("Enter supplier name");return;}
    setSupSaving(true);
    try{
      // Auto-tag with this job's vehicle make as a sensible starting point so the supplier
      // isn't invisible next time the brand filter runs (car_brands used to be left blank
      // here — that was the bug). Then hand off to the full Supplier edit page so brands
      // and other details get set properly, instead of duplicating that picker here.
      const jm=(job.vehicle_make||"").toLowerCase().replace(/[-_]/g," ").trim();
      const matchedBrand=CAR_BRANDS.find(b=>b.toLowerCase()===jm);
      const saved=await onSaveWsSupplier({
        name:supName.trim(),
        phone:supPhone.trim()||null,
        supplier_type:supType?JSON.stringify([supType]):null,
        car_brands:matchedBrand?JSON.stringify([matchedBrand]):null,
      });
      if(saved?.id){
        setFreshSups(prev=>[...(prev||wsSuppliers),saved]);
        setSupplierId(String(saved.id));   // auto-select the new supplier
        setManualPhone("");
        setTypeFilter("");
        setEditingNewSupplier(saved);      // open full edit page to confirm/expand brands
      }
      setAddingSup(false);
      setSupName(""); setSupPhone(""); setSupType("");
    }catch(e){ alert("Add supplier failed: "+e.message); }
    finally{ setSupSaving(false); }
  };

  useEffect(()=>{
    if(!history.length) return;
    const ids=history.map(r=>r.id).filter(Boolean).join(",");
    if(!ids) return;
    setRefreshing(true);
    api.get("ws_sq_replies",`request_id=in.(${ids})&select=*`)
      .then(res=>{ if(Array.isArray(res)) setLocalReplies(res); })
      .catch(()=>{})
      .finally(()=>setRefreshing(false));
  },[]);

  const toggleItem = id => {
    setSelected(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
    setGeneratedLink("");
  };

  // existingMatch (optional): a wsStock row picked from the autocomplete list below
  // the input — reuses its real name/sku instead of minting a fresh one, so picking
  // the same part twice doesn't create two stock rows for it. Falls back to
  // pendingMatch so the Add button / Enter key still know about a per-cylinder
  // pick made a moment ago.
  const addExtra = async (existingMatch) => {
    const match = existingMatch || pendingMatch;
    const v = (match?.name || extraInput).trim();
    if (!v) return;
    if (match?.qty_per_cylinder && !(+extraQty>0)) {
      alert(`How many cylinders does this vehicle have? "${v}" needs one per cylinder — pick a quantity first.`);
      return;
    }
    // A matched stock item's own default_qty (e.g. brake discs = 2, a pair) wins
    // over whatever's currently sitting in the qty picker — clicking a suggestion
    // is a fresh choice, not a continuation of whatever qty was last left selected.
    const qty = match?.default_qty>0 ? +match.default_qty : Math.max(1, +extraQty || 1);
    const sku = match?.sku || makePartSku(v);
    const tempId = "extra_" + Date.now();
    setExtraParts(p => [...p, {id: tempId, label: v, sku, qty, saving: true}]);
    setSelected(p => [...p, tempId]);
    setExtraInput("");
    setExtraQty(1);
    setPendingMatch(null);
    // Insert to job items AND (for brand-new parts only) workshop stock in parallel —
    // qty here is how many are needed for this job, not workshop shelf stock (that
    // stays 0: adding 4 to a job's needed list doesn't mean 4 are sitting on the shelf).
    // Also teach the match's default_qty when a different qty was deliberately picked
    // for it (e.g. brake discs = 2), same self-learning the admin's Add Part screen
    // already does — so the dropdown suggests the right number next time, unprompted.
    if (match && !match.qty_per_cylinder && qty!==(+match.default_qty||1) && onSaveWsStock) {
      onSaveWsStock({id: match.id, default_qty: qty}).catch(()=>{});
    }
    try {
      const [savedItem] = await Promise.all([
        onSaveItem
          ? onSaveItem({job_id: job.id, type: "part", description: v, part_sku: sku, qty, unit_price: 0, total: 0})
          : Promise.resolve(null),
        (!match && onSaveWsStock)
          ? onSaveWsStock({name: v, sku, qty: 0, unit_cost: 0, unit_price: 0, min_qty: 0})
          : Promise.resolve(null),
      ]);
      // Keep the real DB id so removing this row can actually delete it, not just
      // hide it from this modal's checklist while it silently stays on the job.
      setExtraParts(p => p.map(e => e.id===tempId ? {...e, saving: false, saved: true, dbId: savedItem?.id} : e));
    } catch(e) {
      console.error("Add item failed", e);
      setExtraParts(p => p.map(e => e.id===tempId ? {...e, saving: false, error: true} : e));
    }
  };
  const extraQuery = extraInput.trim().toLowerCase();
  const stockMatches = extraQuery.length>=2
    ? wsStock.filter(s=>(s.name||"").toLowerCase().includes(extraQuery)).slice(0,6)
    : [];

  const removeExtra = id => {
    const target = extraParts.find(e => e.id === id);
    setExtraParts(p => p.filter(x => x.id !== id));
    setSelected(p => p.filter(x => x !== id));
    // Actually delete the underlying job item, not just hide it from this checklist —
    // it was already saved to the job the moment it was added above.
    if (target?.dbId && onDeleteItem) onDeleteItem(target.dbId);
  };

  // Qty edits on an already-on-the-job item (jobItemsList row) — preserves
  // whatever unit_price it already has (mechanics never set one) and keeps
  // total consistent with it.
  const updateJobItemQty = (item, newQty) => {
    if (!onSaveItem || newQty===+item.qty) return;
    onSaveItem({...item, qty: newQty, total: (+item.unit_price||0)*newQty});
  };
  // Qty edits on a part added via this modal (extraParts row) — updates the
  // local row immediately and, once its DB id has come back from the initial
  // save, persists the new qty too.
  const updateExtraQty = (extra, newQty) => {
    setExtraParts(p => p.map(x => x.id===extra.id ? {...x, qty: newQty} : x));
    if (onSaveItem && extra.dbId) {
      onSaveItem({id: extra.dbId, job_id: job.id, type: "part", description: extra.label, part_sku: extra.sku, qty: newQty, unit_price: 0, total: 0});
    }
  };

  // Prices already returned for each part on this job (typed-in quotes + supplier link replies),
  // cheapest first. history/quotes are empty for mechanics, so they see no prices here either.
  const priceMap = {}, noStockBy = {};
  const _key = s => (s||"").toLowerCase().trim();
  const _lines = s => { try { return JSON.parse(s||"[]"); } catch { return []; } };
  const _addPrice = (part, name, price) => {
    const k = _key(part), list = (priceMap[k] = priceMap[k] || []);
    if (price > 0 && !list.some(x => x.name===name && x.price===price)) list.push({name, price});
  };
  const _addNoStock = (part, name) => { const k = _key(part); (noStockBy[k] = noStockBy[k] || new Set()).add(name); };
  quotes.forEach(q => _lines(q.line_items).forEach(l => {
    if (l.available==="No stock") _addNoStock(l.name, q.supplier_name||"Supplier");
    else _addPrice(l.name, q.supplier_name||"Supplier", +(l.vat_incl_price||l.price)||0);
  }));
  localReplies.forEach(rep => {
    const req = history.find(r => r.id===rep.request_id);
    if (!req) return;
    _lines(rep.items).forEach(ri => {
      if (ri.condition==="no_stock") _addNoStock(ri.description, req.supplier_name||"Supplier");
      else _addPrice(ri.description, req.supplier_name||"Supplier", +ri.price||0);
    });
  });
  const priceTags = part => {
    const list = [...(priceMap[_key(part)]||[])].sort((a,b)=>a.price-b.price);
    const none = [...(noStockBy[_key(part)]||[])].filter(n=>!list.some(x=>x.name===n));
    if (!list.length && !none.length) return null;
    return (
      <div style={{display:"flex",flexDirection:"column",gap:3,marginTop:4}}>
        {list.map((x,i)=>(
          <div key={i} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:5,background:"rgba(251,191,36,.14)",border:"1px solid rgba(251,191,36,.45)"}}>
            <span style={{minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>💰 {x.name}</span>
            <span style={{flexShrink:0,fontWeight:800,color:"var(--blue)"}}>{i===0&&list.length>1?"⭐ ":""}{fmtAmt(x.price)}</span>
          </div>
        ))}
        {none.length>0&&<div style={{fontSize:10,color:"var(--text3)"}}>🚫 No stock: {none.join(", ")}</div>}
      </div>
    );
  };

  // Build combined list: job items + extras
  const allItems = [
    ...items.filter(i => i.description?.trim()).map(i => ({id: i.id, label: i.description, qty: +i.qty||1, sku: i.part_sku||"", group: (i.work_group||"").trim(), isExtra: false})),
    ...extraParts.map(e => ({id: e.id, label: e.label, qty: +e.qty||1, sku: e.sku||"", isExtra: true})),
  ];
  const selectedItems = allItems.filter(i => selected.includes(i.id));

  const chosenSupplier = supplierList.find(s => String(s.id) === String(supplierId));
  const phone = chosenSupplier?.phone || manualPhone || "";
  const jobVehicle = wsVehicles.find(v => v.id === job.workshop_vehicle_id);

  // Resolve display model name: catalog lookup first (code→name), then workshop vehicle record, then raw job field
  const _catVeh = job.vehicle_model && job.vehicle_make
    ? vehicles.find(v => (v.code===job.vehicle_model||v.model===job.vehicle_model) && (v.make||"").toLowerCase() === (job.vehicle_make||"").toLowerCase())
    : null;
  const dispModel = _catVeh?.model || jobVehicle?.model || job.vehicle_model || "";
  const dispYear  = jobVehicle?.year || job.vehicle_year || "";

  const SEP = "─".repeat(28);
  // Parts listed under their work-group name (e.g. *Cooling*) when the job items
  // have one; numbering runs on across groups. No groups at all = flat list as before.
  const partLines = () => {
    const order = [], byGroup = {};
    selectedItems.forEach(i => { const g = i.group||""; if(!byGroup[g]){ byGroup[g]=[]; order.push(g); } byGroup[g].push(i); });
    const hasGroups = order.some(Boolean);
    let n = 0; const out = [];
    order.forEach(g => {
      if(hasGroups) out.push(`*${g||"Other"}*`);
      byGroup[g].forEach(i => out.push(`${++n}. ${i.label}${i.qty > 1 ? ` x${i.qty}` : ""}`));
    });
    return out;
  };
  const buildMsg = (link="") => [
    `🔧 *Parts Request* — ${shopName}`,
    SEP,
    `🚗 *${job.vehicle_reg||"—"}*  |  ${[job.vehicle_make, dispModel].filter(Boolean).join(" ")||"—"}${dispYear ? "  "+dispYear : ""}${job.vehicle_color ? "  |  "+job.vehicle_color : ""}`,
    job.vin          ? `VIN: \`${job.vin}\`` : null,
    job.engine_no    ? `Engine #: ${job.engine_no}` : null,
    `Job #: *${job.id}*  |  Date: ${job.date_in||"—"}`,
    SEP,
    `*Parts needed:*`,
    ...partLines(),
    SEP,
    customNote.trim() || "Please quote price & availability 🙏",
    ...(link ? [SEP, `🔗 Quote link (tap to price):`, link] : []),
  ].filter(l => l !== null).join("\n");

  const msgLines = buildMsg(generatedLink);
  const waUrl = phone ? waLink(phone, msgLines) : null;

  const vehiclePayload = {
    vehicle_make:  jobVehicle?.make  || job.vehicle_make  || "",
    vehicle_model: dispModel,
    vehicle_year:  dispYear,
    vehicle_color: jobVehicle?.color || job.vehicle_color || "",
    vin:           jobVehicle?.vin   || job.vin           || "",
    engine_no:     jobVehicle?.engine_no || job.engine_no || "",
    photo_front:       jobVehicle?.photo_front       || "",
    photo_front_left:  jobVehicle?.photo_front_left  || "",
    photo_front_right: jobVehicle?.photo_front_right || "",
    photo_left:        jobVehicle?.photo_left        || "",
    photo_right:       jobVehicle?.photo_right       || "",
    photo_rear:        jobVehicle?.photo_rear        || "",
    photo_rear_left:   jobVehicle?.photo_rear_left   || "",
    photo_rear_right:  jobVehicle?.photo_rear_right  || "",
    photo_side:        jobVehicle?.photo_side        || "",
  };

  // Pre-generate the supplier quote link in the background as soon as we have a
  // phone number + selected items, instead of waiting until the "Send via
  // WhatsApp" click. Kicking off the network call *after* the click and only
  // then navigating the popup loses the browser's fresh user-gesture by the
  // time it resolves, which leaves the wa.me tab stuck on its redirect screen
  // (a second click works because generatedLink is cached by then). Generating
  // ahead of time means the click can navigate synchronously.
  const autoLinkKeyRef = useRef("");
  useEffect(()=>{
    if(!phone||!onGenerateLink||selectedItems.length===0||generatedLink||generatingLink) return;
    const key=phone+"|"+selectedItems.map(i=>i.id).join(",");
    if(autoLinkKeyRef.current===key) return;
    const t=setTimeout(()=>{
      autoLinkKeyRef.current=key;
      setGeneratingLink(true);
      const linkItems=selectedItems.map(i=>({description:i.label,qty:i.qty,sku:i.sku}));
      const info={job_id:job.id,vehicle_reg:job.vehicle_reg||"",supplier_id:chosenSupplier?.id||null,supplier_name:chosenSupplier?.name||"",supplier_phone:chosenSupplier?.phone||manualPhone||"",supplier_vat_inclusive:chosenSupplier?.vat_inclusive||false,...vehiclePayload};
      onGenerateLink(info,linkItems).then(setGeneratedLink).catch(()=>{}).finally(()=>setGeneratingLink(false));
    },400);
    return ()=>clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[phone,selectedItems.map(i=>i.id).join(","),generatedLink,generatingLink]);

  const logSend = (viaGroup=false) => {
    if (!onLogSend) return;
    onLogSend({
      job_id:               job.id,
      vehicle_reg:          job.vehicle_reg||"",
      supplier_id:          chosenSupplier?.id||null,
      supplier_name:        chosenSupplier?.name || (manualPhone ? "Manual: "+manualPhone : ""),
      supplier_phone:       chosenSupplier?.phone||manualPhone||"",
      supplier_vat_inclusive: chosenSupplier?.vat_inclusive||false,
      via_group:            viaGroup,
      parts_list:           JSON.stringify(selectedItems.map(i=>i.label)),
      items_json:           JSON.stringify(selectedItems.map(i=>({label:i.label,description:i.label,sku:i.sku||"",qty:i.qty||1,group:i.group||""}))),
      message:              msgLines,
      ...vehiclePayload,
    });
  };

  const copyMsg = () => {
    navigator.clipboard.writeText(msgLines).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    });
  };

  // Once an extra part's onSaveItem finishes and the parent refreshes its items
  // list, the same row starts showing up here too (now with a real DB id) — excluded
  // by SKU so it doesn't render twice while still being tracked as an extra above.
  const extraSkus = new Set(extraParts.map(e=>e.sku).filter(Boolean));
  const _jobItems = items.filter(i => i.description?.trim() && i.type !== "labour" && !(i.part_sku && extraSkus.has(i.part_sku)));
  // Same order as the supplier message: grouped by work_group (first appearance), ungrouped last
  const _grpOf = i => (i.work_group||"").trim();
  const _grpOrder = [...new Set(_jobItems.map(_grpOf))].sort((a,b)=>(a===""?1:0)-(b===""?1:0));
  const jobItemsList = _grpOrder.flatMap(g => _jobItems.filter(i=>_grpOf(i)===g));
  const anyGroups = _grpOrder.some(Boolean);

  return (
    <div style={{maxWidth:520,width:"100%"}}>
      <MHead title="📲 Send to Supplier" onClose={onClose} actions={<HelpIcon topic="supplier-quote"/>}/>

      {/* Car banner */}
      <div style={{background:"var(--surface2)",borderRadius:10,padding:"10px 14px",marginBottom:14,display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        <span style={{fontSize:20}}>🚗</span>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontWeight:700,fontSize:14}}>{job.vehicle_reg||"—"}&nbsp;<span style={{color:"var(--text3)",fontWeight:400,fontSize:13}}>{[job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")||""}</span></div>
          <div style={{fontSize:11,color:"var(--text3)",display:"flex",gap:8,flexWrap:"wrap",marginTop:1}}>
            {job.vehicle_color&&<span>{job.vehicle_color}</span>}
            {job.vin&&<span>VIN: <code style={{fontFamily:"DM Mono,monospace"}}>{job.vin}</code></span>}
            {job.engine_no&&<span>Eng: <code style={{fontFamily:"DM Mono,monospace"}}>{job.engine_no}</code></span>}
          </div>
        </div>
        <code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)",flexShrink:0}}>{job.id}</code>
      </div>

      {/* Parts section */}
      <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:6,display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
        <span>Select Parts to Include</span>
        {(()=>{
          const ids = [...jobItemsList.map(x=>x.id), ...extraParts.map(e=>e.id)];
          if(!ids.length) return null;
          const allOn = ids.every(id=>selected.includes(id));
          return <button type="button" className="btn btn-ghost btn-xs" style={{fontSize:10,padding:"1px 8px",textTransform:"none",letterSpacing:0}}
            onClick={()=>setSelected(p=>allOn?p.filter(x=>!ids.includes(x)):[...new Set([...p,...ids])])}>
            {allOn?"Unselect all":"Select all"}
          </button>;
        })()}
      </div>
      {/* position:relative wrapper so the autocomplete dropdown below can escape the
          box's own overflow:hidden (needed there to clip row backgrounds to the
          rounded corners) instead of being invisibly clipped along with them */}
      <div style={{position:"relative",marginBottom:8}}>
      <div style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden"}}>
        {/* Job items — includes extras from an earlier visit to this modal, since
            extraParts is local state that resets when the modal is closed/reopened */}
        {jobItemsList.map((item, idx) => (
          <Fragment key={item.id}>
          {anyGroups&&(idx===0||_grpOf(jobItemsList[idx-1])!==_grpOf(item))&&(
            <div style={{padding:"6px 12px",fontSize:11,fontWeight:800,letterSpacing:".05em",textTransform:"uppercase",color:"var(--accent)",background:"var(--surface3,var(--surface2))",borderBottom:"1px solid var(--border)",display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
              <span>🗂 {_grpOf(item)||"Other"}</span>
              {(()=>{
                const ids = jobItemsList.filter(x=>_grpOf(x)===_grpOf(item)).map(x=>x.id);
                const allOn = ids.every(id=>selected.includes(id));
                return <button type="button" className="btn btn-ghost btn-xs" style={{fontSize:10,padding:"1px 8px",textTransform:"none",letterSpacing:0}}
                  onClick={()=>setSelected(p=>allOn?p.filter(x=>!ids.includes(x)):[...new Set([...p,...ids])])}>
                  {allOn?"Unselect all":"Select all"}
                </button>;
              })()}
            </div>
          )}
          <label style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",borderBottom:"1px solid var(--border)",cursor:"pointer",background:selected.includes(item.id)?"var(--surface2)":"transparent"}}>
            <input type="checkbox" checked={selected.includes(item.id)} onChange={()=>toggleItem(item.id)}
              style={{width:16,height:16,accentColor:"var(--accent)",cursor:"pointer",flexShrink:0}}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:13,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.description}</div>
              {(item.work_group||item.part_sku)&&<div style={{fontSize:10,color:"var(--text3)",fontFamily:"DM Mono,monospace"}}>{item.work_group&&<span style={{fontFamily:"inherit",fontWeight:700,color:"var(--accent)",marginRight:6}}>🗂 {item.work_group}</span>}{item.part_sku}</div>}
              {priceTags(item.description)}
            </div>
            <select value={+item.qty||1} onClick={ev=>ev.stopPropagation()}
              onChange={ev=>updateJobItemQty(item,+ev.target.value)} title="Quantity needed"
              style={{fontSize:12,fontWeight:700,color:"var(--text)",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:6,padding:"3px 6px",flexShrink:0,cursor:"pointer"}}>
              {qtyOptionsFor(item.qty).map(q=><option key={q} value={q}>×{q}</option>)}
            </select>
            {onDeleteItem&&(
              <button onClick={ev=>{ev.preventDefault();setSelected(p=>p.filter(x=>x!==item.id));onDeleteItem(item.id);}}
                style={{background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:14,padding:"0 2px",flexShrink:0}}>✕</button>
            )}
          </label>
          </Fragment>
        ))}
        {/* Extra parts added manually */}
        {extraParts.map(e => (
          <label key={e.id} style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",borderBottom:"1px solid var(--border)",cursor:"pointer",background:selected.includes(e.id)?"rgba(99,102,241,.06)":"transparent"}}>
            <input type="checkbox" checked={selected.includes(e.id)} onChange={()=>toggleItem(e.id)}
              style={{width:16,height:16,accentColor:"var(--accent)",cursor:"pointer",flexShrink:0}}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:13,fontWeight:600,color:"var(--accent)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.label}</div>
              {e.sku&&<div style={{fontSize:10,color:"var(--text3)",fontFamily:"DM Mono,monospace",marginTop:1}}>
                {e.sku}&nbsp;
                {e.saving&&<span style={{color:"var(--text3)"}}>saving…</span>}
                {e.saved&&<span style={{color:"var(--green)",fontWeight:600}}>✓ added to job</span>}
                {e.error&&<span style={{color:"var(--red)",fontWeight:600}}>✗ save failed</span>}
              </div>}
              {priceTags(e.label)}
            </div>
            <select value={+e.qty||1} onClick={ev=>ev.stopPropagation()}
              onChange={ev=>updateExtraQty(e,+ev.target.value)} title="Quantity needed"
              style={{fontSize:12,fontWeight:700,color:"var(--accent)",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:6,padding:"3px 6px",flexShrink:0,cursor:"pointer"}}>
              {qtyOptionsFor(e.qty).map(q=><option key={q} value={q}>×{q}</option>)}
            </select>
            <button onClick={ev=>{ev.preventDefault();removeExtra(e.id);}}
              style={{background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:14,padding:"0 2px",flexShrink:0}}>✕</button>
          </label>
        ))}
        {/* Add extra part row */}
        <div style={{padding:"8px 10px"}}>
          <div style={{display:"flex",gap:6}}>
            <input className="inp" placeholder="+ Type extra part name & press Enter" autoComplete="off"
              value={extraInput} onChange={e=>{setExtraInput(e.target.value);setPendingMatch(null);}}
              onKeyDown={e=>e.key==="Enter"&&addExtra()}
              style={{flex:1,fontSize:12,padding:"5px 10px"}}/>
            <select className="inp" title="Quantity needed" value={extraQty} onChange={e=>setExtraQty(+e.target.value||"")}
              style={{width:58,fontSize:12,padding:"5px 6px",textAlign:"center",flexShrink:0,cursor:"pointer",
                borderColor:pendingMatch&&!extraQty?"var(--yellow)":undefined}}>
              {extraQty===""&&<option value="">?</option>}
              {qtyOptionsFor(extraQty||1).map(q=><option key={q} value={q}>×{q}</option>)}
            </select>
            <button className="btn btn-ghost btn-xs" onClick={()=>addExtra()} style={{flexShrink:0,fontSize:12,padding:"0 10px"}}>Add</button>
          </div>
          {pendingMatch ? (
            <div style={{fontSize:11,fontWeight:700,color:"var(--yellow)",marginTop:3}}>
              🔧 How many cylinders does this vehicle have? "{pendingMatch.name}" needs one per cylinder.
            </div>
          ) : (
            <div style={{fontSize:10,color:"var(--text3)",marginTop:3}}>
              Searching {wsStock.length} workshop stock item{wsStock.length!==1?"s":""}
            </div>
          )}
        </div>
      </div>
      {/* Autocomplete — a sibling of the bordered box above (not nested inside its
          overflow:hidden) so it's actually visible instead of being clipped.
          Matches against workshop stock so re-typing an existing part reuses its
          SKU instead of minting a duplicate stock row. A match flagged
          qty_per_cylinder (same flag the admin's Add Part screen uses for spark
          plugs/injectors/coils) doesn't get added straight away — it becomes the
          pendingMatch above and waits for a real qty instead of silently taking 1. */}
      {stockMatches.length>0&&!pendingMatch&&(
        <div style={{position:"absolute",top:"100%",left:10,right:66,zIndex:20,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:8,boxShadow:"0 6px 18px rgba(0,0,0,.2)",marginTop:2,overflow:"hidden"}}>
          {stockMatches.map(s=>(
            <button key={s.id||s.sku} type="button"
              onClick={()=>{
                if(s.qty_per_cylinder){ setPendingMatch(s); setExtraInput(s.name); setExtraQty(""); }
                else addExtra(s);
              }}
              style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,width:"100%",padding:"7px 10px",background:"none",border:"none",borderBottom:"1px solid var(--border)",cursor:"pointer",textAlign:"left",fontSize:12,color:"var(--text)"}}>
              <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                {s.name}
                {s.qty_per_cylinder&&<span style={{marginLeft:6,fontSize:9,fontWeight:700,color:"var(--yellow)"}}>🔧 per cylinder</span>}
                {!s.qty_per_cylinder&&+s.default_qty>1&&<span style={{marginLeft:6,fontSize:9,fontWeight:700,color:"var(--accent)"}}>×{s.default_qty} default</span>}
              </span>
              {s.sku&&<span style={{fontSize:10,color:"var(--text3)",fontFamily:"DM Mono,monospace",flexShrink:0}}>{s.sku}</span>}
            </button>
          ))}
        </div>
      )}
      </div>
      {jobItemsList.length===0&&extraParts.length===0&&(
        <div style={{fontSize:12,color:"var(--text3)",marginBottom:8,paddingLeft:4}}>No job items yet — type parts above to include them</div>
      )}

      {/* Supplier selector */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",margin:"14px 0 6px"}}>
        <span style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em"}}>Supplier</span>
        {onSaveWsSupplier&&!addingSup&&(
          <button className="btn btn-ghost btn-xs" style={{border:"1px solid var(--border)",fontWeight:700,fontSize:11}}
            onClick={()=>setAddingSup(true)}>+ New Supplier</button>
        )}
      </div>
      {addingSup&&(
        <div style={{border:"1px solid var(--accent)",borderRadius:10,padding:"12px 14px",marginBottom:10,background:"rgba(255,122,46,.04)"}}>
          <div style={{fontWeight:700,fontSize:12,marginBottom:10,color:"var(--accent)"}}>➕ New Supplier</div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:8}}>
            <input className="inp" style={{flex:"2 1 160px"}} value={supName} onChange={e=>setSupName(e.target.value)} placeholder="Supplier name *" autoFocus
              onKeyDown={e=>{if(e.key==="Enter")handleAddSupplier();}}/>
            <input className="inp" style={{flex:"2 1 140px"}} value={supPhone} onChange={e=>setSupPhone(e.target.value)} placeholder="Phone: +27 83 123 4567"
              onKeyDown={e=>{if(e.key==="Enter")handleAddSupplier();}}/>
            <select className="inp" style={{flex:"1 1 120px"}} value={supType} onChange={e=>setSupType(e.target.value)}>
              <option value="">— Type —</option>
              <option value="New Spares">New Spares</option>
              <option value="Used Parts">Used Parts</option>
              <option value="Dealer">Dealer</option>
            </select>
          </div>
          <div style={{fontSize:11,color:"var(--text3)",marginBottom:8}}>Tagged for {job.vehicle_make||"this vehicle's make"} automatically — you'll get the full edit page next to add any other makes they cover.</div>
          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>{setAddingSup(false);setSupName("");setSupPhone("");setSupType("");}}>Cancel</button>
            <button className="btn btn-primary btn-sm" style={{flex:2}} onClick={handleAddSupplier} disabled={supSaving||!supName.trim()}>
              {supSaving?"Saving...":"✅ Save & Select"}
            </button>
          </div>
        </div>
      )}
      {editingNewSupplier&&(
        <WsSupplierModal
          item={editingNewSupplier}
          onSave={async(payload)=>{
            const updated=await onSaveWsSupplier(payload);
            setFreshSups(prev=>(prev||wsSuppliers).map(s=>String(s.id)===String(editingNewSupplier.id)?{...s,...updated}:s));
            setEditingNewSupplier(null);
          }}
          onClose={()=>setEditingNewSupplier(null)}/>
      )}
      {supplierList.length > 0 && (()=>{
        const normMake=(job.vehicle_make||"").toLowerCase().replace(/[-_]/g," ").trim();
        const parseBrands=s=>{if(!s.car_brands)return [];if(Array.isArray(s.car_brands))return s.car_brands;try{return JSON.parse(s.car_brands);}catch{return [];}};
        const matchesMake=s=>parseBrands(s).some(b=>{const nb=b.toLowerCase().replace(/[-_]/g," ").trim();return nb===normMake||nb.includes(normMake)||normMake.includes(nb);});
        const brandPool=normMake&&supplierList.some(matchesMake)?supplierList.filter(matchesMake):supplierList;
        return (
          <div style={{display:"flex",gap:8,marginBottom:8}}>
            <select className="inp" style={{flex:"0 0 auto",width:150}} value={typeFilter}
              onChange={e=>{setTypeFilter(e.target.value);setSupplierId("");}}>
              <option value="">All Types</option>
              <option value="New Spares">New Spares</option>
              <option value="Used Parts">Used Parts</option>
              <option value="Dealer">Dealer</option>
            </select>
            <select className="inp" style={{flex:1}} value={supplierId} onChange={e=>{setSupplierId(e.target.value);setManualPhone("");setGeneratedLink("");}}>
              <option value="">— Select supplier —</option>
              {(()=>{
                const pool=brandPool.filter(s=>{
                  if(!typeFilter) return true;
                  const types=s.supplier_type?(Array.isArray(s.supplier_type)?s.supplier_type:(()=>{try{return JSON.parse(s.supplier_type);}catch{return [];}})()):[];
                  return types.includes(typeFilter);
                });
                // Keep the selected supplier visible even if brand/type filters exclude it
                if(supplierId&&!pool.some(s=>String(s.id)===String(supplierId))){
                  const cs=supplierList.find(s=>String(s.id)===String(supplierId));
                  if(cs) pool.unshift(cs);
                }
                return pool.map(s=>(
                  <option key={s.id} value={s.id}>{s.name}{s.phone?` · ${s.phone}`:""}</option>
                ));
              })()}
            </select>
          </div>
        );
      })()}
      {supplierList.length === 0 && !addingSup && (
        <div style={{fontSize:12,color:"var(--text3)",marginBottom:6,padding:"8px 12px",background:"var(--surface2)",borderRadius:8,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <span style={{flex:1,minWidth:180}}>No suppliers saved yet — add one here, or type a number below</span>
          {onSaveWsSupplier&&<button className="btn btn-primary btn-sm" style={{flexShrink:0}} onClick={()=>setAddingSup(true)}>+ New Supplier</button>}
        </div>
      )}
      <input className="inp" placeholder="Or enter phone number: +27 83 123 4567"
        value={manualPhone} onChange={e=>{setManualPhone(e.target.value);setSupplierId("");setGeneratedLink("");}}
        style={{marginBottom:14}}/>

      {/* Custom note */}
      <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:6}}>
        Custom note <span style={{fontWeight:400,textTransform:"none",fontSize:10}}>(optional — replaces sign-off)</span>
      </div>
      <textarea className="inp" placeholder="e.g. Urgent — needed by tomorrow morning 🙏"
        value={customNote} onChange={e=>setCustomNote(e.target.value)}
        style={{minHeight:46,marginBottom:14,fontSize:13,resize:"vertical"}}/>

      {/* Preview */}
      <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em",marginBottom:6}}>Message Preview</div>
      <pre style={{background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:10,padding:"12px 14px",fontSize:12,lineHeight:1.65,whiteSpace:"pre-wrap",wordBreak:"break-word",maxHeight:180,overflowY:"auto",marginBottom:14,color:"var(--text1)",fontFamily:"DM Mono,monospace"}}>
        {msgLines}
      </pre>

      {/* Actions */}
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        {/* Direct WhatsApp — auto-generates quote link first */}
        {phone&&(
          <button
            disabled={generatingLink}
            style={{width:"100%",background:generatingLink?"#4ade80":"#25D366",border:"none",fontSize:15,padding:"13px 0",fontWeight:700,borderRadius:10,color:"#fff",cursor:generatingLink?"not-allowed":"pointer",transition:"background .2s"}}
            onClick={async()=>{
              if(generatingLink) return;
              // Open blank window NOW (synchronous) so browsers don't block the popup
              const win=window.open("about:blank","_blank");
              let link=generatedLink;
              let linkFailed=false;
              if(!link&&onGenerateLink&&selectedItems.length>0){
                setGeneratingLink(true);
                try{
                  const linkItems=selectedItems.map(i=>({description:i.label,qty:i.qty,sku:i.sku}));
                  const info={job_id:job.id,vehicle_reg:job.vehicle_reg||"",supplier_id:chosenSupplier?.id||null,supplier_name:chosenSupplier?.name||"",supplier_phone:chosenSupplier?.phone||manualPhone||"",supplier_vat_inclusive:chosenSupplier?.vat_inclusive||false,...vehiclePayload};
                  link=await onGenerateLink(info,linkItems);
                  setGeneratedLink(link);
                }catch(e){ linkFailed=true; }
                finally{setGeneratingLink(false);}
              }
              // onGenerateLink already inserted the DB record — only log manually if it failed
              if(linkFailed) logSend(false);
              const fullMsg=buildMsg(link||"");
              const url=waLink(phone,fullMsg);
              if(win) win.location=url; else window.open(url,"_blank");
            }}>
            {generatingLink?"⏳ Generating link…":"📲 Send via WhatsApp"}
          </button>
        )}
        {/* WhatsApp Group — copy message then open group */}
        {chosenSupplier?.group_link&&(
          <button style={{width:"100%",background:"#128C7E",border:"none",fontSize:14,padding:"12px 0",fontWeight:700,borderRadius:10,color:"#fff",cursor:"pointer"}}
            onClick={async()=>{
              let link=generatedLink;
              let linkFailed=false;
              if(!link&&onGenerateLink&&selectedItems.length>0){
                setGeneratingLink(true);
                try{
                  const linkItems=selectedItems.map(i=>({description:i.label,qty:i.qty,sku:i.sku}));
                  const info={job_id:job.id,vehicle_reg:job.vehicle_reg||"",supplier_id:chosenSupplier?.id||null,supplier_name:chosenSupplier?.name||"",supplier_phone:chosenSupplier?.phone||manualPhone||"",supplier_vat_inclusive:chosenSupplier?.vat_inclusive||false,...vehiclePayload};
                  link=await onGenerateLink(info,linkItems);
                  setGeneratedLink(link);
                  await new Promise(r=>setTimeout(r,2000));
                }catch(e){ linkFailed=true; }
                finally{setGeneratingLink(false);}
              }
              if(linkFailed) logSend(true);
              const fullMsg=buildMsg(link||"");
              navigator.clipboard.writeText(fullMsg).then(()=>{ window.open(chosenSupplier.group_link,"_blank"); });
            }}>
            👥 Copy & Open Group Chat
          </button>
        )}
        {/* Fallback — nothing selected yet */}
        {!phone&&!chosenSupplier?.group_link&&(
          <button disabled style={{width:"100%",fontSize:14,padding:"13px 0",opacity:.45,borderRadius:10,border:"1px solid var(--border)",background:"var(--surface2)",cursor:"not-allowed"}}>
            📲 Select a supplier or enter a phone above
          </button>
        )}
        <button className="btn btn-ghost" style={{width:"100%",fontSize:13,padding:"10px 0",borderRadius:10}} onClick={copyMsg}>
          {copied ? "✓ Copied!" : "📋 Copy Message"}
        </button>
        {/* Show generated link if already produced */}
        {generatedLink&&(
          <div style={{fontSize:11,color:"#38bdf8",background:"rgba(56,189,248,.06)",border:"1px solid rgba(56,189,248,.25)",borderRadius:8,padding:"6px 10px",wordBreak:"break-all"}}>
            🔗 {generatedLink}
          </div>
        )}
        {generatedLink&&(
          <div style={{background:"rgba(56,189,248,.08)",border:"1px solid rgba(56,189,248,.3)",borderRadius:10,padding:"10px 12px"}}>
            <div style={{fontSize:11,color:"#38bdf8",fontWeight:700,marginBottom:6}}>🔗 Share this link with supplier:</div>
            <div style={{display:"flex",gap:6,alignItems:"center"}}>
              <input readOnly value={generatedLink} style={{flex:1,fontSize:11,padding:"6px 8px",borderRadius:6,border:"1px solid var(--border)",background:"var(--surface3)",color:"var(--text1)",fontFamily:"monospace"}}
                onFocus={e=>e.target.select()}/>
              <button className="btn btn-ghost btn-sm" style={{flexShrink:0,fontSize:11}} onClick={()=>{navigator.clipboard.writeText(generatedLink).then(()=>{setLinkCopied(true);setTimeout(()=>setLinkCopied(false),2000);});}}>
                {linkCopied?"✓ Copied":"Copy"}
              </button>
            </div>
          </div>
        )}
        <button className="btn btn-ghost" style={{width:"100%",fontSize:13,borderRadius:10}} onClick={onClose}>Close</button>
      </div>

      {/* Send history for this job */}
      {history.length>0&&(
        <div style={{marginTop:18,borderTop:"1px solid var(--border)",paddingTop:14}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
            <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".07em"}}>
              📋 Send History ({history.length})
            </div>
            <button disabled={refreshing} onClick={()=>{
              const ids=history.map(r=>r.id).filter(Boolean).join(",");
              if(!ids) return;
              setRefreshing(true);
              api.get("ws_sq_replies",`request_id=in.(${ids})&select=*`)
                .then(res=>{ if(Array.isArray(res)) setLocalReplies(res); })
                .catch(()=>{})
                .finally(()=>setRefreshing(false));
            }} style={{fontSize:11,padding:"3px 10px",borderRadius:6,border:"1px solid var(--border)",background:"var(--surface3)",cursor:refreshing?"not-allowed":"pointer",color:"var(--text2)"}}>
              {refreshing?"…":"🔄 Refresh"}
            </button>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {history.map((r,i)=>{
              const parts = (() => { try { return JSON.parse(r.parts_list||"[]"); } catch { return []; } })();
              const dt = r.sent_at ? new Date(r.sent_at).toLocaleString(undefined,{dateStyle:"short",timeStyle:"short"}) : "";
              const existingQuote = quotes.find(q=>q.request_id===r.id);
              const qLines = existingQuote ? (() => { try { return JSON.parse(existingQuote.line_items||"[]"); } catch { return []; } })() : [];
              const digitalReply = localReplies.find(rep=>rep.request_id===r.id);
              const replyItems = digitalReply ? (() => { try { return JSON.parse(digitalReply.items||"[]"); } catch { return []; } })() : [];
              const inStockReplies = replyItems.filter(ri=>ri.condition!=="no_stock");
              const noStockReplies = replyItems.filter(ri=>ri.condition==="no_stock");
              // Nudge: no reply and no quote yet → show how long it has been waiting, a reminder button, and suppliers not asked yet
              const unanswered = !digitalReply && !existingQuote;
              const waitH = r.sent_at ? Math.floor((Date.now()-new Date(r.sent_at).getTime())/36e5) : 0;
              const waitTxt = waitH>=48 ? `${Math.floor(waitH/24)} days` : `${waitH} h`;
              const overdue = unanswered && waitH>=4;
              const askedNames = new Set(history.map(h=>(h.supplier_name||"").trim().toLowerCase()).filter(Boolean));
              const notAsked = overdue ? wsSuppliers.filter(sp=>sp.name&&!askedNames.has(sp.name.trim().toLowerCase())).slice(0,4) : [];
              const remindUrl = (overdue&&r.supplier_phone) ? waLink(r.supplier_phone, `Hi ${r.supplier_name||""}, a gentle reminder about the parts quote I sent you ${waitTxt} ago for ${job.vehicle_reg||"our job"}. Could you please reply with your prices today?${r.token?`
${window.location.origin}?ws_supreq=${r.token}`:""}
Thank you!`) : null;
              return (
                <div key={r.id||i} style={{background:"var(--surface2)",borderRadius:10,padding:"10px 12px",fontSize:12,border:digitalReply?"1px solid rgba(56,189,248,.3)":existingQuote?"1px solid rgba(52,211,153,.3)":"1px solid transparent"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4,gap:6}}>
                    <span style={{fontWeight:700,color:"#25D366",flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                      {r.token?"🔗":"📲"} {r.supplier_name||r.supplier_phone||"Unknown"}
                    </span>
                    <div style={{display:"flex",gap:4,alignItems:"center",flexShrink:0}}>
                      {r.token&&<span style={{fontSize:10,background:"rgba(56,189,248,.12)",color:"#38bdf8",borderRadius:4,padding:"1px 5px",fontWeight:600}}>Link</span>}
                      {digitalReply&&<span style={{fontSize:10,background:"rgba(52,211,153,.12)",color:"var(--green)",borderRadius:4,padding:"1px 5px",fontWeight:600}}>Replied ✅</span>}
                      {unanswered&&<span style={{fontSize:10,background:overdue?"rgba(239,68,68,.12)":"var(--surface3)",color:overdue?"var(--red)":"var(--text3)",borderRadius:4,padding:"1px 5px",fontWeight:700}}>⏳ No reply · {waitTxt}</span>}
                      <span style={{fontSize:10,color:"var(--text3)"}}>{dt}</span>
                    </div>
                  </div>
                  <div style={{color:"var(--text2)",lineHeight:1.6,marginBottom:6}}>{parts.join(" · ")||"—"}</div>

                  {/* Digital reply summary */}
                  {digitalReply&&replyItems.length>0&&(
                    <div style={{background:"rgba(56,189,248,.06)",border:"1px solid rgba(56,189,248,.2)",borderRadius:8,padding:"8px 10px",marginBottom:6}}>
                      <div style={{fontSize:11,color:"#38bdf8",fontWeight:700,marginBottom:6}}>🔗 Supplier Digital Reply</div>
                      {inStockReplies.map((ri,j)=>(
                        <div key={j} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"3px 0",borderBottom:"1px solid rgba(56,189,248,.1)"}}>
                          <div style={{flex:1}}>
                            <span style={{color:"var(--text1)"}}>{ri.description}</span>
                            {ri.supplier_part_no&&<span style={{color:"var(--text3)",fontSize:10,marginLeft:6,fontFamily:"monospace"}}>{ri.supplier_part_no}</span>}
                            {ri.notes&&<span style={{color:"var(--text3)",fontSize:10,marginLeft:6,fontStyle:"italic"}}>{ri.notes}</span>}
                          </div>
                          <div style={{display:"flex",gap:6,alignItems:"center",flexShrink:0}}>
                            <span style={{fontSize:10,color:ri.condition==="in_stock"?"var(--green)":"#fbbf24",fontWeight:600}}>{ri.condition==="in_stock"?"✅ Stock":"📦 Order"}</span>
                            {+ri.price>0&&<span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,color:"var(--accent)"}}>{(+ri.price).toLocaleString(undefined,{minimumFractionDigits:2})}</span>}
                          </div>
                        </div>
                      ))}
                      {noStockReplies.length>0&&(
                        <div style={{marginTop:4,padding:"3px 0"}}>
                          <span style={{fontSize:10,color:"var(--red)",fontWeight:600}}>❌ No Stock: </span>
                          <span style={{color:"var(--text3)",fontSize:11}}>{noStockReplies.map(ri=>ri.description).join(", ")}</span>
                        </div>
                      )}
                      {onCreatePO&&inStockReplies.some(ri=>+ri.price>0)&&(
                        <button onClick={()=>onCreatePO({supplier_name:r.supplier_name||"",supplier_id:r.supplier_id||null,job_id:job.id,items:inStockReplies.map(ri=>({description:ri.description,sku:ri.sku||"",supplier_part_no:ri.supplier_part_no||"",qty:ri.qty||1,unit_price:+ri.price||0,condition:ri.condition==="can_order"?"to_order":"in_stock"}))})}
                          style={{marginTop:8,fontSize:11,padding:"4px 12px",borderRadius:6,border:"1px solid rgba(56,189,248,.4)",background:"rgba(56,189,248,.1)",cursor:"pointer",color:"#38bdf8",fontWeight:600,width:"100%"}}>
                          📦 Create Purchase Order from Reply
                        </button>
                      )}
                    </div>
                  )}

                  {/* Manual quote summary if entered */}
                  {existingQuote&&(
                    <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",marginBottom:6,padding:"6px 10px",background:"rgba(52,211,153,.08)",borderRadius:7}}>
                      <span style={{fontSize:11,color:"var(--green)",fontWeight:700}}>💰 Quote received</span>
                      {qLines.filter(l=>+l.price>0).map((l,j)=>(
                        <span key={j} style={{fontSize:11,color:"var(--text2)"}}>{l.name}: <strong>{(+(l.vat_incl_price||l.price)).toLocaleString(undefined,{minimumFractionDigits:2})}</strong>{l.vat_incl_price&&l.vat_incl_price!==l.price?<span style={{fontSize:10,color:"#f59e0b"}}> incl.VAT</span>:null}</span>
                      ))}
                      {existingQuote.total>0&&<span style={{fontSize:12,fontWeight:800,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",marginLeft:"auto"}}>Total: {(+existingQuote.total).toLocaleString(undefined,{minimumFractionDigits:2})}</span>}
                    </div>
                  )}
                  <div style={{display:"flex",gap:6,alignItems:"center"}}>
                    <button
                      onClick={()=>setQuoteTarget({request:r, existingQuote: existingQuote||null})}
                      style={{fontSize:11,padding:"4px 12px",borderRadius:6,border:"1px solid var(--border)",background:existingQuote?"rgba(52,211,153,.12)":"var(--surface3)",cursor:"pointer",color:existingQuote?"var(--green)":"var(--text2)",fontWeight:600}}>
                      {existingQuote?"✏️ Edit Quote":"💰 Enter Quote"}
                    </button>
                    {r.token&&(
                      <button
                        onClick={()=>{const url=`${window.location.origin}?ws_supreq=${r.token}`;navigator.clipboard.writeText(url).then(()=>alert("Link copied!")).catch(()=>alert(url));}}
                        style={{fontSize:11,padding:"4px 12px",borderRadius:6,border:"1px solid rgba(56,189,248,.4)",background:"rgba(56,189,248,.08)",cursor:"pointer",color:"#38bdf8",fontWeight:600}}>
                        📋 Copy Link
                      </button>
                    )}
                    {remindUrl&&(
                      <a href={remindUrl} target="_blank" rel="noreferrer"
                        style={{fontSize:11,padding:"4px 12px",borderRadius:6,border:"1px solid rgba(37,211,102,.4)",background:"rgba(37,211,102,.1)",color:"#25D366",fontWeight:700,textDecoration:"none"}}>
                        🔔 Remind
                      </a>
                    )}
                    {onDeleteSend&&(
                      <button
                        onClick={()=>{ if(window.confirm("Delete this send record and its entered quote prices?")) onDeleteSend(r.id); }}
                        style={{fontSize:11,padding:"4px 10px",borderRadius:6,border:"1px solid rgba(239,68,68,.3)",background:"rgba(239,68,68,.08)",cursor:"pointer",color:"#ef4444",fontWeight:600}}>
                        🗑️
                      </button>
                    )}
                  </div>
                  {overdue&&(
                    <div style={{marginTop:8,fontSize:11,color:"var(--red)",background:"rgba(239,68,68,.07)",borderRadius:7,padding:"6px 10px",lineHeight:1.5}}>
                      No reply for {waitTxt} — send a reminder, or ask another supplier above.
                      {notAsked.length>0&&<div style={{color:"var(--text2)"}}>Not asked yet: {notAsked.map(sp=>sp.name).join(", ")}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quote entry modal */}
      {quoteTarget&&(
        <SupplierQuoteModal
          request={quoteTarget.request}
          existingQuote={quoteTarget.existingQuote}
          recordPartNo={!!wsSuppliers.find(s=>String(s.id)===String(quoteTarget.request.supplier_id))?.record_part_no}
          settings={settings}
          onSave={async(d)=>{ if(onSaveQuote) await onSaveQuote(d); setQuoteTarget(null); }}
          onClose={()=>setQuoteTarget(null)}/>
      )}
    </div>
  );
}

// Bookmarklet: run on the 7zap.com tab (after copying a VIN) to auto-paste + search,
// since 7zap is a client-side app with no VIN-in-URL deep link.
const SEVENZAP_BOOKMARKLET = `javascript:(async function(){try{const v=(await navigator.clipboard.readText()).trim();if(!v){alert('Copy a VIN first');return}let i=document.querySelector('.ant-input[placeholder="VIN search"]');if(!i){const o=document.querySelector('.vin-input');if(o)o.click();await new Promise(r=>setTimeout(r,400));i=document.querySelector('.ant-input[placeholder="VIN search"]')}if(!i){alert('Open the VIN search box on 7zap first, then click this bookmark again.');return}i.focus();const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(i,v);i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,150));const b=i.closest('.ant-input-group')?.querySelector('.ant-input-search-button');if(b)b.click();else i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))}catch(e){alert('Bookmarklet error: '+e.message)}})();`;

// Bookmarklet: run on the chinacarmart.com/pages/parts tab (after copying a VIN). Waits 2s for the
// page to settle, pastes the copied VIN into the VIN box and presses "Decode VIN".
const CCM_BOOKMARKLET = `javascript:(async function(){try{await new Promise(r=>setTimeout(r,2000));const v=(await navigator.clipboard.readText()).trim();if(!v){alert('Copy a VIN first');return}const i=document.querySelector('input.ccm-parts-vin-input');if(!i){alert('Open chinacarmart.com/pages/parts first, then click this bookmark again.');return}i.focus();const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(i,v);i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,300));const b=document.querySelector('button[id^="decodeBtn"]');if(b)b.click()}catch(e){alert('Bookmarklet error: '+e.message)}})();`;

// ═══════════════════════════════════════════════════════════════
// VIN DECODER
// ═══════════════════════════════════════════════════════════════
export function decodeVin(vin) {
  if (!vin || vin.length < 11) return null;
  const v = vin.toUpperCase();

  // Position 10 (index 9) = model year
  const YR = {A:[1980,2010],B:[1981,2011],C:[1982,2012],D:[1983,2013],E:[1984,2014],
    F:[1985,2015],G:[1986,2016],H:[1987,2017],J:[1988,2018],K:[1989,2019],
    L:[1990,2020],M:[1991,2021],N:[1992,2022],P:[1993,2023],R:[1994,2024],
    S:[1995],T:[1996],V:[1997],W:[1998],X:[1999],Y:[2000],
    '1':[2001],'2':[2002],'3':[2003],'4':[2004],'5':[2005],
    '6':[2006],'7':[2007],'8':[2008],'9':[2009]};
  const yc = v[9], ys = YR[yc];
  const year = ys ? (ys.length===2 ? `${ys[0]} / ${ys[1]}` : String(ys[0])) : '?';

  // WMI (positions 1–3)
  const wmi = v.substring(0,3);
  const wmi2 = v.substring(0,2);

  // Country from first char
  const CC = {
    '1':'USA','2':'Canada','3':'Mexico','4':'USA','5':'USA',
    '6':'Australia','7':'New Zealand','8':'Argentina','9':'Brazil',
    A:'South Africa',B:'Angola / Kenya',C:'Ivory Coast',
    D:'Germany',E:'Spain',F:'France',G:'UK',H:'Switzerland',
    J:'Japan',K:'Korea',L:'China',M:'India',N:'Netherlands',
    P:'Philippines',R:'Taiwan',S:'UK / Sweden',T:'Hungary / Thailand',
    U:'Hungary',V:'France / Croatia',W:'Germany',X:'Russia',
    Y:'Sweden / Finland',Z:'Italy'
  };
  const country = CC[v[0]] || '—';

  // Make from WMI
  const WMI_MAP = {
    WAU:'Audi (DE)',WA1:'Audi Q (DE)',TRU:'Audi (HU)',
    WVW:'Volkswagen (DE)',AAV:'Volkswagen (SA)',
    WBA:'BMW (DE)',WBS:'BMW M (DE)',WBY:'BMW i (DE)',WBX:'BMW X (DE)',
    WDB:'Mercedes-Benz (DE)',WDC:'Mercedes-Benz SUV (DE)',WDD:'Mercedes-Benz (DE)',
    WDF:'Mercedes-Benz Vans',W1K:'Mercedes-Benz',
    WMW:'Mini (DE)',
    WP0:'Porsche (DE)',WP1:'Porsche Cayenne (DE)',
    WJM:'Rolls-Royce (DE)',SCA:'Rolls-Royce (UK)',
    SAJ:'Jaguar (UK)',SAL:'Land Rover (UK)',
    VSS:'SEAT (ES)',TMB:'Škoda (CZ)',
    VF1:'Renault (FR)',VF3:'Peugeot (FR)',
    ZAR:'Alfa Romeo (IT)',ZFA:'Fiat (IT)',
    W0L:'Opel / Vauxhall (DE)',
    KMH:'Hyundai (KR)',KMJ:'Hyundai (KR)',
    KNA:'Kia (KR)',KND:'Kia SUV (KR)',
    JHM:'Honda (JP)',JN1:'Nissan (JP)',JN6:'Nissan (JP)',
    JMZ:'Mazda (JP)',JS3:'Suzuki (JP)',JS4:'Suzuki (JP)',
    AAT:'Toyota (SA)',
    // BYD (CN) — per chinavehiclehistory.com/en/manufacturer/byd: genuine BYD VINs
    // always start with "L" (China); LVV is the main Shenzhen Pingshan passenger-car
    // plant (Atto 3, Seal, Han, Tang, Dolphin, Seagull), LSV covers other domestic
    // plants (Xi'an/Changsha/Hefei — Qin Plus, Song Plus, commercial models), LGX is
    // the export-market production code.
    LVV:'BYD (CN)', LSV:'BYD (CN)', LGX:'BYD (CN)',
  };
  const JT_MAKES = {JT:'Toyota (JP)',JA:'Isuzu (JP)',JD:'Daihatsu (JP)',JM:'Mazda (JP)'};
  const make = WMI_MAP[wmi] || WMI_MAP[wmi2] || JT_MAKES[wmi2] || `WMI: ${wmi}`;

  // European VINs have ZZZ padding at positions 4–6; model code is at positions 7–8 (index 6–7)
  const isEuro = v.substring(3,6)==='ZZZ';
  const mc = isEuro ? v.substring(6,8) : null;

  // Audi model codes
  const AUDI_M = {
    '4L':'Q7 2005–2015','4M':'Q7 2015–','GA':'Q8 2018–',
    '8R':'Q5 2008–2017','FY':'Q5 2017–',
    '8U':'Q3 2011–2018','F3':'Q3 2018–',
    '8P':'A3 2003–2013','8V':'A3 2013–2020','8Y':'A3 2020–',
    '8J':'TT 2006–2014','8S':'TT 2014–',
    '8E':'A4 2000–2008','8K':'A4 2008–2015','B9':'A4 2015–',
    '8T':'A5 2007–2016','F5':'A5 2016–',
    '4F':'A6 2004–2011','4G':'A6 2011–2018','C8':'A6 2018–',
    '4E':'A8 2002–2009','4H':'A8 2009–2017','4N':'A8 2017–',
    'RS':'RS model','SQ':'SQ model',
  };
  // VW model codes
  const VW_M = {
    '1J':'Golf IV 1997–2003','1K':'Golf V 2003–2008',
    '5K':'Golf VI 2008–2012','AU':'Golf VII 2012–2019','CD':'Golf VIII 2019–',
    '3C':'Passat B6 2005–2010','3G':'Passat B8 2014–',
    '5N':'Tiguan 2007–2016','AD':'Tiguan 2016–',
    '7P':'Touareg 2010–2018','CR':'Touareg 2018–',
    '6R':'Polo V 2009–2017','AW':'Polo VI 2017–',
    '6S':'Polo Vivo 2010–2019','6C':'Polo 2014–2017',
    '2K':'Caddy 2004–2015','SB':'Caddy 2015–',
    'S1':'Amarok 2010–','7N':'Sharan 2010–',
    '1T':'Touran 2003–2010','5T':'Touran 2015–',
  };

  let model = null;
  if (mc) {
    if (wmi==='WAU'||wmi==='WA1'||wmi==='TRU') model = AUDI_M[mc] || `Code: ${mc}`;
    else if (wmi==='WVW'||wmi==='AAV')          model = VW_M[mc]   || `Code: ${mc}`;
  }

  // Assembly plant (position 11, index 10)
  const pc = v[10];
  const AUDI_P  = {A:'Ingolstadt',B:'Brussels',D:'Neckarsulm',H:'Győr (HU)',N:'Neckarsulm'};
  const BMW_P   = {A:'Munich',C:'Regensburg',D:'Dingolfing',F:'Oxford (Mini)',G:'Graz (AT)',J:'Leipzig',P:'Spartanburg (US)',R:'Rosslyn (SA)'};
  const MB_P    = {A:'Sindelfingen',B:'Bremen',E:'Rastatt',H:'Hambach (Smart)',K:'Tuscaloosa (US)',P:'East London (SA)'};
  const TOYOTA_P= {A:'Tahara (JP)',B:'Motomachi (JP)',C:'Tsutsumi (JP)',E:'Proton (Durban SA)',T:'Proton (SA)',Z:'Johannesburg (SA)'};

  let plant = null;
  if      (wmi==='WAU'||wmi==='WA1') plant = AUDI_P[pc]  ? `${AUDI_P[pc]} (${pc})`  : null;
  else if (wmi==='WBA'||wmi==='WBS') plant = BMW_P[pc]   ? `${BMW_P[pc]} (${pc})`   : null;
  else if (wmi==='WDB'||wmi==='WDC'||wmi==='WDD') plant = MB_P[pc] ? `${MB_P[pc]} (${pc})` : null;
  else if (wmi==='AAT'||wmi2==='JT') plant = TOYOTA_P[pc]? `${TOYOTA_P[pc]} (${pc})`: null;

  return {year, country, make, model, plant};
}

// ═══════════════════════════════════════════════════════════════
// WORKSHOP JOB DETAIL
// ═══════════════════════════════════════════════════════════════
function WorkshopJobDetail({onGoToScrapMatch,job,items,invoice,quotes=[],jobs=[],onChecklistSaved,parts=[],partFitments=[],settings,vehicles=[],onRefreshVehicles,wsVehicles=[],wsCustomers=[],wsStock=[],wsServices=[],wsSuppliers=[],wsSupplierRequests=[],wsSupplierQuotes=[],wsPurchaseOrders=[],onSaveWsSupplierRequest,onDeleteWsSupplierRequest,onSaveWsSupplierQuote,onSaveWsStock,onSaveWsService,onDeleteWsService,onSaveWsSupplier,onApplySupplierPrice,onBack,onSaveJob,onDeleteJob,onMoveJob,onSaveItem,onDeleteItem,onSaveInvoice,onUpdateInvoice,onDeleteInvoice,onSaveQuote,onDeleteQuote,onConvertQuoteToInvoice,onSendQuoteForApproval,onSaveWsVehicle,onPatchWsVehicle,onSubmitBuyoutOffer,onConfirmBuyoutOffer,wsRole="main",sqReplies=[],onGenerateWsQuoteLink,onSaveWsPurchaseOrder,onViewPurchaseOrders,onViewPO,onSaveWsLicenceRenewal,wsLicenceRenewals=[],onUpdateWsLicenceRenewal,onGoToStock,onGoToSpareShop,wsId=null,wsProfile={},onSaveWsProfile,wsProfiles=[],wsFriends=[],onAddWsFriend,onRemoveWsFriend,mainBranchId=null,branches=[],wsShopRequests=[],onSaveWsShopRequest,sourceBooking=null,onPatchWsBooking,onSaveWsBooking,initialTab="car",onRefresh,wsLocked=false,userCtx=null,onOpenJob,openSupplierSend=false,t}) {
  const [msgOpen,setMsgOpen]=useState(false); // customer-message draft window
  // Local currency formatter using the workshop's own settings currency
  const _wsC = curSym(settings.currency||getSettings().currency);
  const fmtAmt = v => `${_wsC}${(+v||0).toLocaleString()}`;
  // Most recent licence renewal request tied to this job (or, failing that,
  // this exact plate — a renewal can outlive the job it was requested from,
  // e.g. requested during checkup, job closed before the disc comes back).
  const jobRenewals = wsLicenceRenewals
    .filter(r=>r.job_id===job.id || (r.vehicle_reg&&job.vehicle_reg&&r.vehicle_reg===job.vehicle_reg))
    .sort((a,b)=>new Date(b.submitted_at||0)-new Date(a.submitted_at||0));
  const latestRenewal = jobRenewals[0]||null;
  const renewalStatusBadge = (r) => {
    const colors={pending:"var(--yellow)",submitted:"var(--blue)",completed:"var(--green)",cancelled:"var(--red)"};
    const c=colors[r.status]||"var(--text3)";
    return <span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:10,background:`${c}20`,color:c,textTransform:"uppercase",letterSpacing:".03em"}}>{r.status||"pending"}</span>;
  };
  // "Sent to X" only really means anything if that's ALSO where things stand —
  // once the agent has moved status past "pending" some other way (marked it
  // Submitted/Completed manually, no matching agent existed at request time,
  // etc.), saying "not sent to an agent" next to a Submitted badge reads as a
  // contradiction. Only claim "not sent" while status is still pending; once
  // it's moved on with no recorded agent, say nothing rather than mislead.
  const renewalSentLabel = (r) => {
    if (r.sent_to_agent_name || r.sent_to_agent_phone) {
      return <>Sent to <strong style={{color:"var(--text)"}}>{r.sent_to_agent_name||"agent"}</strong>{r.sent_to_agent_phone?` (${r.sent_to_agent_phone})`:""}</>;
    }
    return (r.status||"pending")==="pending" ? "Not sent to an agent yet" : null;
  };
  // Auto-advance job.status as a side effect of a real action (sending a
  // supplier price request / shop request → Quoting; placing a supplier
  // order → Ordered) — forward-only, so it never regresses a job that's
  // already further along (e.g. Done, or Ordered when a follow-up quote
  // request goes out).
  const JOB_STATUS_ORDER=["Pending","Checkup","In Progress","Quoting","Ordered","Done","Delivered"];
  const advanceJobStatus = (targetStatus) => {
    const curIdx=JOB_STATUS_ORDER.indexOf(job.status);
    const targetIdx=JOB_STATUS_ORDER.indexOf(targetStatus);
    if(targetIdx>curIdx) onSaveJob({...job, status:targetStatus});
  };
  // Resolve catalog vehicle code to display model name (e.g. "FD57E" → "RANGER S-CAB DRL-H.LAMP")
  const resolvedVehicleModel = vehicles.find(v=>(v.code===job.vehicle_model||v.model===job.vehicle_model)&&normMake(v.make)===normMake(job.vehicle_make))?.model||job.vehicle_model;
  // Reschedule the customer's requested date — lives only on the source
  // workshop_bookings row (jobs don't keep their own copy), patched via
  // onPatchWsBooking so it's picked up next time sourceBooking is derived.
  const rescheduleSourceBooking = async(newDate) => {
    if(!sourceBooking||!onPatchWsBooking) return;
    await onPatchWsBooking(sourceBooking.id,{preferred_date:newDate||null});
  };
  const bookingWaLink = (msg) => {
    const phone=sourceBooking?.customer_phone||"";
    return phone ? waLink(phone, msg) : "#";
  };
  // "New Booking for this Vehicle" — vehicle/customer are already known from the job,
  // so unlike the public booking link (which requires scanning a licence disc to
  // identify the vehicle) this just needs the complaint + a preferred date.
  const submitNewBooking = async () => {
    if(!onSaveWsBooking||!newBooking||savingBooking) return;
    if(!newBooking.complaint?.trim()) return;
    setSavingBooking(true);
    try{
      await onSaveWsBooking({
        vehicle_reg:job.vehicle_reg||"", vehicle_make:job.vehicle_make||"", vehicle_model:job.vehicle_model||"",
        vehicle_year:job.vehicle_year||"", vehicle_color:job.vehicle_color||"",
        vin:job.vin||"", engine_no:job.engine_no||"",
        customer_name:job.customer_name||"", customer_phone:job.customer_phone||"", customer_email:job.customer_email||"",
        complaint:newBooking.complaint.trim(), preferred_date:newBooking.preferred_date||null,
        workshop_vehicle_id:job.workshop_vehicle_id||null,
      });
      setNewBooking(null);
    }finally{setSavingBooking(false);}
  };
  const [editJob,      setEditJob]      = useState(false);
  const [addingItem,   setAddingItem]   = useState(null); // null | 'part' | 'labour' | 'combo'
  // Privacy mode — hide cost prices & markup while a customer is watching the screen
  const [hideCosts,    setHideCosts]    = useState(()=>{try{return localStorage.getItem("ws_hide_costs")==="1";}catch{return false;}});
  const toggleHideCosts=()=>setHideCosts(v=>{const n=!v;try{localStorage.setItem("ws_hide_costs",n?"1":"0");}catch{/* private mode */}return n;});
  const [creatingInv,  setCreatingInv]  = useState(false);
  const [editingInv,   setEditingInv]   = useState(false);
  const [deletingInv,  setDeletingInv]  = useState(false);
  const [paymentModal, setPaymentModal] = useState(false);
  const [statementModal,setStatementModal]=useState(false);
  const [quoteModal,   setQuoteModal]   = useState(false);  // create/edit quote
  const [depositModal, setDepositModal] = useState(false);  // record deposit already received on the quote
  const [creatingNewQuote,setCreatingNewQuote]=useState(false); // true = "+ New Quote" (blank), false = editing the selected one
  const [activeQuoteId,setActiveQuoteId]=useState(null); // which of this job's (possibly several) quotes is selected
  const quote = quotes.find(q=>q.id===activeQuoteId) || quotes[0] || null;
  const [deletingQuote,setDeletingQuote]= useState(false);
  const [quoteSrcForInv,setQuoteSrcForInv]= useState(null); // quote being converted to invoice
  const [approvalModal, setApprovalModal] = useState(false);
  const [deliveryModal, setDeliveryModal] = useState(false);
  const [moveModal,     setMoveModal]     = useState(false);
  const [supplierModal, setSupplierModal] = useState(!!openSupplierSend);
  const [createPoOpen,  setCreatePoOpen]  = useState(false);
  const [newBooking,    setNewBooking]    = useState(null); // {complaint,preferred_date} while the modal is open
  // "Send job card" to a mechanic / painter: a short WhatsApp-ready message + a read-only link to this
  // job's details and car photos (public ?jobcard=<token> page, no prices or customer details).
  const [sendMech, setSendMech] = useState(null); // {role,name,phone,contactId,contacts,save,link,msg,err,busy,copied}
  const ownerWsId = job.workshop_id||wsProfile?.id||null;
  // The recipient's name + role travel inside the link, so the mechanic / painter never has to type or choose them
  const withTo=(base,name,role)=>base+(name?`&name=${encodeURIComponent(name)}&role=${role}`:"");
  const buildJobMsg=(role,link,name="")=>{
    const car=[job.vehicle_year,job.vehicle_make,resolvedVehicleModel].filter(Boolean).join(" ");
    return [
      name?`Hi ${name},`:"",
      `${role==="painter"?"🎨":"🔧"} JOB CARD ${job.id}`,
      wsProfile?.name?`From: ${wsProfile.name}`:"",
      job.vehicle_reg?`Plate: ${job.vehicle_reg}`:"",
      car?`Car: ${car}`:"",
      job.mileage?`KM: ${(+job.mileage).toLocaleString()} km`:"",
      job.date_in?`Date: ${job.date_in}`:"",
      job.complaint?`Complaint: ${job.complaint}`:"",
      job.notes?`Note: ${job.notes}`:"",
      name&&sends.some(x=>(x.name||"").trim().toLowerCase()===name.trim().toLowerCase())
        ?"This is the same job card link as before. Open it again to add new items or change your price.":
      role==="painter"?"Please check the damage and send me your price at the bottom of the page.":"Please do the inspection on this car — open the link below, tick each item OK / Issue, add photos, upload any report (PDF), then send your price at the bottom.",
      link?`📷 Car photos, details & inspection: ${link}`:"",
    ].filter(Boolean).join("\n");
  };
  // Replies the mechanic / painter sent back from the job card link: name + priced lines
  const [replies, setReplies] = useState([]);
  const [showReplies, setShowReplies] = useState(false);
  const [payFor, setPayFor] = useState(null); // {name,role,phone}: opens that mechanic's payment + balance account
  const [sends, setSends] = useState([]); // who the job card was sent to (so we can show "waiting" until they reply)
  const loadReplies=()=>{
    api.fresh("workshop_job_sends",`job_id=eq.${encodeURIComponent(job.id)}&order=sent_at.desc`)
      .then(r=>setSends(Array.isArray(r)?r:[])).catch(()=>setSends([]));
    return api.fresh("workshop_job_replies",`job_id=eq.${encodeURIComponent(job.id)}&order=created_at.desc`)
      .then(r=>setReplies(Array.isArray(r)?r:[])).catch(()=>setReplies([]));
  };
  useEffect(()=>{ loadReplies(); },[job.id]);
  const replyLines=r=>Array.isArray(r.lines)?r.lines:(()=>{try{return JSON.parse(r.lines||"[]");}catch{return[];}})();
  // Accept / reject a mechanic's price. Rejecting (with a note) lets him change it on the same link; accepting locks it.
  const [decUi, setDecUi] = useState(null); // {id, mode:"reject"|"done", note, kind}
  const jobBaseLink=async()=>{
    const cur=await api.fresh("workshop_jobs",`id=eq.${encodeURIComponent(job.id)}&select=share_token`);
    let tk=Array.isArray(cur)?cur[0]?.share_token:null;
    if(!tk){ tk=makeToken()+makeToken(); await api.patch("workshop_jobs","id",job.id,{share_token:tk}); }
    return `${window.location.origin}${window.location.pathname}?jobcard=${tk}`;
  };
  const decideReply=async(r,decision,note="")=>{
    const patch={decision,decision_note:(note||"").trim()||null,decided_at:decision?new Date().toISOString():null};
    const res=await api.patch("workshop_job_replies","id",r.id,patch);
    if(res&&!Array.isArray(res)&&(res.code||res.message)){ alert(`❌ ${res.message||res.code}\n\nRun the reply-decision SQL in Supabase first.`); return false; }
    await loadReplies(); return true;
  };
  const tellMechDecision=async(r,kind,note)=>{
    let link=""; try{ link=(await jobBaseLink())+`&name=${encodeURIComponent(r.mechanic_name)}&role=${r.role==="painter"?"painter":"mechanic"}`; }catch{/* send without the link */}
    const reg=job.vehicle_reg||job.id; const total=fmtAmt(r.total??0);
    const msg=kind==="accepted"
      ?`Hi ${r.mechanic_name}, your price ${total} for ${reg} is accepted. Thank you.`
      :kind==="reopened"
        ?`Hi ${r.mechanic_name}, you can change your price for ${reg} again. Open the same link and press Update reply:\n${link}`
        :`Hi ${r.mechanic_name}, please change your price for ${reg}.${note?` ${note}`:""}\nOpen the same link and press Update reply:\n${link}`;
    const ph=(sends.find(sd=>(sd.name||"").trim().toLowerCase()===(r.mechanic_name||"").trim().toLowerCase())||{}).phone||"";
    window.open(ph?waLink(ph,msg):`https://wa.me/?text=${encodeURIComponent(msg)}`,"_blank");
  };
  // "Save to my contacts" ticked for a new person: store name + WhatsApp + role once, pick them from a list next time
  const saveNewContact=()=>{
    const s=sendMech;
    if(!s||s.contactId||!s.save||!s.name.trim()||!s.phone.trim()||!ownerWsId) return;
    api.insert("workshop_contacts",{id:makeId("WCT"),workshop_id:ownerWsId,name:s.name.trim(),phone:s.phone.trim(),role:s.role,created_at:new Date().toISOString()}).catch(()=>{});
    setSendMech(x=>x&&({...x,save:false}));
  };
  // Remember who the job card went to, so the quote screen can show "waiting" until their reply arrives
  const logSend=async()=>{
    const s=sendMech; const nm=s?.name?.trim();
    if(!nm) return;
    const now=new Date().toISOString();
    const prev=sends.find(x=>(x.name||"").trim().toLowerCase()===nm.toLowerCase()&&Date.now()-new Date(x.sent_at).getTime()<120000);
    try{
      if(prev) await api.patch("workshop_job_sends","id",prev.id,{sent_at:now,role:s.role,phone:s.phone.trim()||null});
      else await api.insert("workshop_job_sends",{id:makeId("JS"),job_id:job.id,name:nm,phone:s.phone.trim()||null,role:s.role,sent_at:now});
    }catch{/* table missing: the send still goes out, it just will not show as waiting */}
    loadReplies();
  };
  const onSent=()=>{ saveNewContact(); logSend(); };
  const replyAfter=(name,sentAt)=>replies.find(r=>(r.mechanic_name||"").trim().toLowerCase()===(name||"").trim().toLowerCase()&&new Date(r.created_at)>=new Date(sentAt)-60000);
  const openSendMech=async()=>{
    setSendMech({role:"mechanic",name:"",phone:"",contactId:"",contacts:[],save:false,link:"",msg:"",err:"",busy:true,copied:false});
    try{
      // reuse the job's existing token so a link sent earlier keeps working
      const cur=await api.fresh("workshop_jobs",`id=eq.${encodeURIComponent(job.id)}&select=share_token`);
      if(!Array.isArray(cur)) throw new Error(cur?.message||"Could not read the job");
      let tk=cur[0]?.share_token;
      if(!tk){
        tk=makeToken()+makeToken();
        const r=await api.patch("workshop_jobs","id",job.id,{share_token:tk});
        if(r&&!Array.isArray(r)&&(r.code||r.message)) throw new Error(r.message||r.code);
      }
      const link=`${window.location.origin}${window.location.pathname}?jobcard=${tk}`;
      let contacts=[];
      if(ownerWsId){
        const cr=await api.fresh("workshop_contacts",`workshop_id=eq.${encodeURIComponent(ownerWsId)}&order=name.asc`).catch(()=>[]);
        contacts=Array.isArray(cr)?cr:[];
      }
      setSendMech(s=>({...s,busy:false,link,contacts,msg:buildJobMsg("mechanic",link)}));
    }catch(e){
      setSendMech(s=>({...s,busy:false,err:`${e.message||e} — has the share_token column been added to workshop_jobs?`}));
    }
  };
  const [savingBooking, setSavingBooking] = useState(false);
  const [jobTab,        setJobTab]        = useState(initialTab||"menu");
  const [oeSearch,      setOeSearch]      = useState("");
  const [editPriceId,   setEditPriceId]   = useState(null);
  const [editPriceVal,  setEditPriceVal]  = useState("");
  const [editQtyId,     setEditQtyId]     = useState(null);
  const [editQtyVal,    setEditQtyVal]    = useState("");
  const [editMarkupId,  setEditMarkupId]  = useState(null);
  const [editMarkupVal, setEditMarkupVal] = useState("");
  const [editDescId,    setEditDescId]    = useState(null);
  const [bigEdit,        setBigEdit]       = useState(null); // phone: enlarged edit pop-up for one quote line
  const [editDescVal,   setEditDescVal]   = useState("");
  const [descOverrides,     setDescOverrides]     = useState({});
  const [partTypeOverrides, setPartTypeOverrides] = useState({});
  const [editRemarkId,      setEditRemarkId]      = useState(null);
  const [editRemarkVal,     setEditRemarkVal]      = useState("");
  const [remarkOverrides,   setRemarkOverrides]   = useState({});
  const [sortOverrides,     setSortOverrides]     = useState({}); // optimistic item.id -> sort_order, ahead of the save round-trip
  const [pricePopup,    setPricePopup]    = useState(null); // {item, costs, markup, selIdx}
  const [resendPopup,   setResendPopup]   = useState(null); // {item, req} — resend an unanswered supplier inquiry
  const [resendMsg,     setResendMsg]     = useState("");
  const [resendDel,     setResendDel]     = useState(false); // delete-inquiry confirm step inside the resend popup
  // Work groups: instant local view of work_group / group_done changes while the PATCH is in flight
  const [grpOv,         setGrpOv]         = useState({});
  const [grpModal,      setGrpModal]      = useState(false);
  // Drop a local override once the refreshed DB row agrees with it (so other devices' changes show up)
  useEffect(()=>{
    setGrpOv(o=>{
      let changed=false; const n={...o};
      Object.keys(o).forEach(id=>{
        const it=items.find(i=>String(i.id)===id);
        if(!it||Object.entries(o[id]).every(([k,v])=>(it[k]??null)===(v??null)||(k==="group_done"&&!it[k]&&!v))){ delete n[id]; changed=true; }
      });
      return changed?n:o;
    });
  },[items]);
  const applyGroupChanges = async (changes) => {
    const prev = {};
    changes.forEach(c=>{ prev[c.id]=grpOv[c.id]; });
    setGrpOv(o=>{ const n={...o}; changes.forEach(({id,...rest})=>{ n[id]={...(n[id]||{}),...rest}; }); return n; });
    const results = await Promise.all(changes.map(({id,...rest})=>api.patch("workshop_job_items","id",id,rest).catch(e=>({message:e.message}))));
    const bad = results.find(r=>r&&!Array.isArray(r)&&(r.message||r.code));
    if (bad) {
      setGrpOv(o=>{ const n={...o}; changes.forEach(c=>{ if(prev[c.id]===undefined) delete n[c.id]; else n[c.id]=prev[c.id]; }); return n; });
      throw new Error("Could not save the group — run the work_group SQL in Supabase first. ("+(bad.message||bad.code)+")");
    }
    // Refresh the job items in the background so printing / sending the quote right away uses the new groups
    try{ onRefresh&&onRefresh(); }catch{ /* non-critical */ }
  };
  const [wsShopReqModal, setWsShopReqModal] = useState(false);
  const [wsShopPartView, setWsShopPartView] = useState(null); // spare shop part info popup
  const [returnQuoteOpen,  setReturnQuoteOpen]  = useState(false);
  const [returnQuoteTarget,setReturnQuoteTarget]= useState(null); // {request, existingQuote}
  const [movePinOpen,      setMovePinOpen]      = useState(false);
  const [movePinVal,       setMovePinVal]        = useState("");
  const [movePinErr,       setMovePinErr]        = useState("");
  const [photoLightbox,    setPhotoLightbox]    = useState(null); // null | index into visible photos
  const [wsShopPartPhotoLightbox, setWsShopPartPhotoLightbox] = useState(null);
  const [linePartImgLightbox, setLinePartImgLightbox] = useState(null); // main-inventory photo enlarge for a parts/labour row
  const [renewalModal,  setRenewalModal]  = useState(false);
  const [renewalDocsModal, setRenewalDocsModal] = useState(false);
  const [applyingExpiry, setApplyingExpiry] = useState(false);
  const [serviceHistModal, setServiceHistModal] = useState(false);
  const [showMoreActions,  setShowMoreActions]  = useState(false);
  const [showJobMenu,      setShowJobMenu]      = useState(false);
  const [showPrintMenu,    setShowPrintMenu]    = useState(false);
  const [showBookingDetails, setShowBookingDetails] = useState(false);
  const [editingBkDate, setEditingBkDate] = useState(false);
  const [addingPastRecord, setAddingPastRecord] = useState(false);
  const [pastRec, setPastRec] = useState({date_in:"",date_out:"",mileage:"",complaint:"",diagnosis:"",mechanic:"",notes:""});
  const [savingPastRec, setSavingPastRec] = useState(false);
  const [spareShopPartsCount, setSpareShopPartsCount] = useState(null);
  const [isMobile,      setIsMobile]      = useState(()=>window.innerWidth<=700);
  const [showVinSearch, setShowVinSearch] = useState(false);
  const [showOePanel,   setShowOePanel]   = useState(false);
  const [vinPopup,      setVinPopup]      = useState(false);
  const [inspectPopup,  setInspectPopup]  = useState(false);
  const [carPopup,      setCarPopup]      = useState(false);
  // "Offer to buy instead" — undefined while loading, null once confirmed there's
  // no pending offer for this vehicle, or the existing row otherwise.
  const [buyoutOffer,     setBuyoutOffer]     = useState(undefined);
  const [buyoutModal,     setBuyoutModal]     = useState(false);
  const [buyoutForm,      setBuyoutForm]      = useState({year:"",mileage:"",model:"",phone:"",price:"",notes:"",forPartsOnly:false});
  const [buyoutSubmitting,setBuyoutSubmitting]= useState(false);
  const [buyoutError,     setBuyoutError]     = useState("");
  const [buyoutConfirming,setBuyoutConfirming]= useState(false);
  // Pre-fill once per open from job data / workshop profile — fields stay
  // editable since job data is often incomplete or wrong (no mileage on
  // file, internal catalog code instead of a real model description, etc.).
  useEffect(()=>{
    if(!buyoutModal) return;
    setBuyoutForm(f=>({
      ...f,
      year: f.year||job.vehicle_year||"",
      mileage: f.mileage||job.mileage||"",
      model: f.model||resolvedVehicleModel||"",
      phone: f.phone||wsProfile?.whatsapp||wsProfile?.phone||"",
    }));
  },[buyoutModal]); // eslint-disable-line react-hooks/exhaustive-deps
  // Scoped, cheap lookup — workshop users never load the full car_sales_listings
  // table client-side (that fetch is gated to role car_sales/carsales_admin), so
  // this can't reuse any already-loaded state; it queries just this one vehicle.
  const refreshBuyoutOffer = useCallback(()=>{
    const reg=(job.vehicle_reg||"").trim();
    if(!reg){ setBuyoutOffer(null); return; }
    api.get("car_sales_listings",`vehicle_reg=eq.${encodeURIComponent(reg)}&status=in.(pending_confirmation,pending_review)&select=id,status,price,notes&limit=1`)
      .then(rows=>setBuyoutOffer(Array.isArray(rows)&&rows[0]?rows[0]:null))
      .catch(()=>setBuyoutOffer(null));
  },[job.vehicle_reg]);
  useEffect(()=>{ refreshBuyoutOffer(); },[refreshBuyoutOffer]);
  const submitBuyout = async () => {
    if(!buyoutForm.price||buyoutSubmitting) return;
    const phoneDigits=(buyoutForm.phone||"").replace(/\D/g,"");
    if(phoneDigits.length<6){ setBuyoutError("Enter a valid contact phone number (at least 6 digits)."); return; }
    setBuyoutSubmitting(true); setBuyoutError("");
    try{
      const r = await onSubmitBuyoutOffer(job,{
        price:buyoutForm.price, notes:buyoutForm.notes,
        year:buyoutForm.year, mileage:buyoutForm.mileage, model:buyoutForm.model,
        phone:buyoutForm.phone, forPartsOnly:buyoutForm.forPartsOnly,
      });
      if(r?.ok){ setBuyoutOffer(r.listing); setBuyoutModal(false); setBuyoutForm({year:"",mileage:"",model:"",phone:"",price:"",notes:"",forPartsOnly:false}); }
      else setBuyoutError(r?.message||"Failed to save the offer.");
    } finally { setBuyoutSubmitting(false); }
  };
  const handleConfirmBuyout = async () => {
    if(!buyoutOffer||buyoutConfirming) return;
    setBuyoutConfirming(true);
    try{
      const r = await onConfirmBuyoutOffer(buyoutOffer.id);
      if(r?.ok) setBuyoutOffer(p=>p?{...p,status:"pending_review"}:p);
      else alert(r?.message||"Failed to confirm the offer.");
    } finally { setBuyoutConfirming(false); }
  };
  // Main/manager can correct the price on their own pending offer (the Car Sales
  // team sees the new price on the same listing row).
  const [buyoutPriceEdit,   setBuyoutPriceEdit]   = useState(null); // null = not editing, else the input text
  const [buyoutPriceSaving, setBuyoutPriceSaving] = useState(false);
  const saveBuyoutPrice = async () => {
    const p = parseFloat(buyoutPriceEdit);
    if(!buyoutOffer||buyoutPriceSaving||!(p>0)) return;
    setBuyoutPriceSaving(true);
    try{
      const res = await api.patch("car_sales_listings","id",buyoutOffer.id,{price:p});
      if(res&&!Array.isArray(res)&&res.message) alert(res.message);
      else { setBuyoutOffer(o=>o?{...o,price:p}:o); setBuyoutPriceEdit(null); }
    } catch(e){ alert("Failed to change the price — check your connection and try again."); }
    finally { setBuyoutPriceSaving(false); }
  };
  const buyoutPriceEditor = wsRole==="mechanic" ? null : (
    buyoutPriceEdit===null
      ? <button className="btn btn-ghost btn-sm" style={{marginTop:8}} onClick={()=>setBuyoutPriceEdit(String(buyoutOffer?.price||""))}>✏️ Change price</button>
      : <div style={{display:"flex",gap:6,marginTop:8,alignItems:"center"}}>
          <input className="inp" type="number" autoFocus style={{flex:1,minWidth:0}} value={buyoutPriceEdit} onChange={e=>setBuyoutPriceEdit(e.target.value)}/>
          <button className="btn btn-primary btn-sm" disabled={buyoutPriceSaving||!(parseFloat(buyoutPriceEdit)>0)} onClick={saveBuyoutPrice}>{buyoutPriceSaving?"Saving…":"Save"}</button>
          <button className="btn btn-ghost btn-sm" onClick={()=>setBuyoutPriceEdit(null)}>Cancel</button>
        </div>
  );
  const [docsPopup,     setDocsPopup]     = useState(false);
  const [docsPopupTab,  setDocsPopupTab]  = useState("photos");
  const [payPopup,      setPayPopup]      = useState(false);
  const [quotePopup,    setQuotePopup]    = useState(false);
  const [quotePopupTab, setQuotePopupTab] = useState("quote");
  const [quotePopupQuoteOnly, setQuotePopupQuoteOnly] = useState(false);
  const [matchModelOpen, setMatchModelOpen] = useState(false);
  const [matchModelSearch, setMatchModelSearch] = useState("");
  const [matchCompareIdx, setMatchCompareIdx] = useState(null); // null | index into the Front/Rear/Side label set — opens side-by-side compare view
  const [matchModelSelected, setMatchModelSelected] = useState(null);
  const [matchAutoSuggestion, setMatchAutoSuggestion] = useState(null); // { vehicle, source: 'cache'|'year', yearDecoded? }
  const [matchVinInfoOpen, setMatchVinInfoOpen] = useState(false); // VIN Decoded panel — collapsed by default to save space for photo comparison
  // request-unmatched-vehicle-to-admin (Match Vehicle Model modal)
  const [matchReqOpen, setMatchReqOpen] = useState(false);
  const [matchReqSaving, setMatchReqSaving] = useState(false);
  const [matchReqDone, setMatchReqDone] = useState(false);
  const [matchReqForm, setMatchReqForm] = useState({make:"",model:"",year_from:"",year_to:"",vin:"",engine_no:"",reg:"",notes:"",photo1:"",photo2:""});

  useEffect(()=>{
    if(!matchModelOpen){ setMatchAutoSuggestion(null); setMatchModelSelected(null); return; }
    const scannedMake=(job.vehicle_make||"").toLowerCase().split(" ")[0];

    // Score a vehicle by similarity to search term + year proximity
    const scoreV=(v,term,year)=>{
      const vCode=(v.code||"").toUpperCase(),vModel=(v.model||"").toUpperCase(),t=(term||"").toUpperCase().trim();
      let s=0;
      if(t){
        if(vCode&&vCode===t) s+=80;
        else if(vModel===t) s+=70;
        else if(vCode&&t.length>=4&&vCode.slice(0,4)===t.slice(0,4)) s+=40;
        else if(vCode&&t.length>=3&&(vCode.includes(t.slice(0,5))||t.includes(vCode.slice(0,5)))) s+=25;
        else if(t.length>=3&&(vModel.includes(t.slice(0,5))||t.includes(vModel.slice(0,5)))) s+=20;
      }
      if(year&&!isNaN(year)){
        const from=parseInt(v.year_from||0),to=v.year_to?parseInt(v.year_to):new Date().getFullYear()+1;
        if(year>=from&&year<=to){const range=Math.max(1,to-from);s+=Math.max(2,Math.min(20,Math.round(20-range*0.4)));}
      }
      return Math.min(100,s);
    };

    let year=parseInt(job.vehicle_year);
    if(isNaN(year)&&job.vin){
      const d=decodeVin(job.vin);
      if(d&&d.year&&d.year!=="?"){
        const ys=d.year.includes("/")?d.year.split("/").map(s=>s.trim()).sort((a,b)=>b-a)[0]:d.year;
        year=parseInt(ys);
      }
    }
    // Strip a leading make prefix baked into the stored model text (e.g. "LEXUS IS" → "IS")
    // so the search box and scoring both work off the model name alone.
    const makeUC=(job.vehicle_make||"").trim().toUpperCase();
    let initSearch=(job.vehicle_model||job.vehicle_make||"").trim();
    if(makeUC&&initSearch.toUpperCase().startsWith(makeUC)) initSearch=initSearch.slice(makeUC.length).trim();
    setMatchModelSearch(initSearch);

    const autoSelectBest=(term)=>{
      const candidates=vehicles.filter(v=>v.model&&(!scannedMake||(v.make||"").toLowerCase().includes(scannedMake)));
      const best=candidates.map(v=>({v,s:scoreV(v,term,year)})).filter(x=>x.s>=30).sort((a,b)=>b.s-a.s)[0];
      if(best) setMatchModelSelected(best.v);
    };

    if(job.vin&&job.vin.length>=12){
      const vin_prefix=job.vin.slice(0,12).toUpperCase();
      api.get("ws_vin_model_cache",`vin_prefix=eq.${vin_prefix}&limit=1`)
        .then(rows=>{
          if(rows&&rows.length>0){
            const cached=rows[0];
            const v=vehicles.find(v=>v.model===cached.model&&(!scannedMake||(v.make||"").toLowerCase().includes(scannedMake)));
            if(v){ setMatchAutoSuggestion({vehicle:v,source:"cache"}); setMatchModelSelected(v); return; }
          }
          autoSelectBest(initSearch);
        })
        .catch(()=>autoSelectBest(initSearch));
    } else {
      autoSelectBest(initSearch);
    }
  },[matchModelOpen]);

  useEffect(()=>{const fn=()=>setIsMobile(window.innerWidth<=700);window.addEventListener("resize",fn);return()=>window.removeEventListener("resize",fn);},[]);
  // Local spare-shop reply state — fetched fresh every time this job opens so
  // we are never blocked on the parent's stale wsShopRequests prop.
  const [localShopRequests, setLocalShopRequests] = useState(wsShopRequests);
  const refreshLocalShopRequests = useCallback(async()=>{
    api.cacheInvalidate("ws_shop_requests");
    const d = await api.getFirst("ws_shop_requests",`job_id=eq.${job.id}&select=*&order=created_at.desc`,50).catch(()=>null);
    if(Array.isArray(d)) setLocalShopRequests(d);
  },[job.id]);
  useEffect(()=>{
    refreshLocalShopRequests();
  },[refreshLocalShopRequests]);
  // Fetch the count of spare-shop parts that actually fit this vehicle so the badge
  // on the "Parts for..." button matches what the shop page shows.
  useEffect(()=>{
    const linkedBranchId=wsProfile?.linked_branch_id;
    if(!linkedBranchId||!onGoToSpareShop||!job.vehicle_make){setSpareShopPartsCount(null);return;}
    const _jMake=normMake(job.vehicle_make);
    const _jModel=(job.vehicle_model||"").toLowerCase();
    const _byMake=vehicles.filter(v=>normMake(v.make)===_jMake);
    let matchV=_byMake;
    if(_jModel){
      matchV=_byMake.filter(v=>(v.code||"").toLowerCase()===_jModel);
      if(matchV.length===0) matchV=_byMake.filter(v=>(v.model||"").toLowerCase()===_jModel);
      if(matchV.length===0) matchV=_byMake.filter(v=>{
        const vm=(v.model||"").toLowerCase();
        return vm && (vm.includes(_jModel)||_jModel.includes(vm));
      });
    }
    const vIds=[...new Set(matchV.map(v=>String(v.id)))];
    let cancelled=false;
    (async()=>{
      if(!vIds.length){ if(!cancelled)setSpareShopPartsCount(null); return; }
      // Fetch part_fitments fresh from the DB rather than trusting the in-memory
      // partFitments prop — this badge is usually viewed from a different login
      // than whoever last edited fitments in Inventory, so the local cache is
      // frequently stale (this was the actual bug: badge/count not reflecting
      // fitments added or removed elsewhere).
      const FC=50;const fchunks=[];for(let i=0;i<vIds.length;i+=FC)fchunks.push(vIds.slice(i,i+FC));
      const fitRows=await Promise.all(fchunks.map(c=>api.fresh("part_fitments",`vehicle_id=in.(${c.join(",")})&select=part_id`).catch(()=>[])));
      const fitIds=[...new Set(fitRows.flat().map(f=>String(f.part_id)))];
      const ids=new Set();
      // Only count fitment-linked parts — text/model matching is excluded here
      // to prevent showing parts that don't actually fit this specific vehicle.
      if(fitIds.length>0){
        const CHUNK=300;
        const chunks=[];
        for(let i=0;i<fitIds.length;i+=CHUNK) chunks.push(fitIds.slice(i,i+CHUNK));
        const pages=await Promise.all(chunks.map(c=>api.get("parts",`id=in.(${c.join(",")})&select=id`).catch(()=>[])));
        pages.flat().forEach(p=>ids.add(String(p.id)));
      }
      if(!cancelled)setSpareShopPartsCount(ids.size||null);
    })();
    return()=>{cancelled=true;};
  },[job.vehicle_make,job.vehicle_model,wsProfile?.linked_branch_id,mainBranchId,vehicles]);
  // When spare shop part popup opens with a part_id but no photo,
  // fetch the latest part row directly so a recently-added photo shows immediately.
  useEffect(()=>{
    if(!wsShopPartView) return;
    if(wsShopPartView.part_photo) return; // already have photo
    const pid = wsShopPartView.part_id;
    const sku = (wsShopPartView.sku||"").trim();
    if(!pid && !sku) return;
    api.cacheInvalidate("parts");
    const query = pid
      ? `id=eq.${pid}&select=id,photos,photo_url,image_url,sku,oe_number`
      : `or=(sku.eq.${encodeURIComponent(sku)},oe_number.eq.${encodeURIComponent(sku)})&select=id,photos,photo_url,image_url,sku,oe_number`;
    api.getFirst("parts", query, 1).then(rows=>{
      const p = Array.isArray(rows)?rows[0]:null;
      if(!p) return;
      const ph = (()=>{if(Array.isArray(p.photos)) return p.photos; try{return JSON.parse(p.photos||"[]");}catch{return[];}})();
      const photo = ph[0]||p.image_url||p.photo_url||"";
      const gallery = ph.length?ph:[p.image_url,p.photo_url].filter(Boolean);
      if(photo) setWsShopPartView(prev=>prev?{...prev,part_photo:photo,part_photos:gallery,sku:prev.sku||p.sku||p.oe_number||""}:prev);
    }).catch(()=>{});
  },[wsShopPartView?.part_id, wsShopPartView?.sku, wsShopPartView?.part_photo]);
  const [refreshing,    setRefreshing]    = useState(false);
  const [quoteRefreshing, setQuoteRefreshing] = useState(false);
  const [vehRefreshing, setVehRefreshing] = useState(false);
  const [noteEdit,      setNoteEdit]      = useState(false);
  const [noteVal,       setNoteVal]       = useState(job.notes||"");
  const [savingNote,    setSavingNote]    = useState(false);
  useEffect(()=>{ setNoteVal(job.notes||""); },[job.notes]);
  const [complaintEdit,  setComplaintEdit]  = useState(false);
  const [complaintVal,   setComplaintVal]   = useState(job.complaint||"");
  const [savingComplaint,setSavingComplaint]= useState(false);
  const [mileageEdit,    setMileageEdit]    = useState(false);
  const [mileageVal,     setMileageVal]     = useState(job.mileage||"");
  const [savingMileage,  setSavingMileage]  = useState(false);
  useEffect(()=>{ setComplaintVal(job.complaint||""); },[job.complaint]);
  const [pendingPayModal, setPendingPayModal] = useState(false);
  const [showLabelModal,  setShowLabelModal]  = useState(false);
  // Derive which items are excluded from a fresh quote build from the job's existing quote
  // selection (if any) — so the checklist matches what was actually saved/sent, not "everything".
  const excludedFromQuote=(q)=>{
    if(!q?.selected_item_ids) return new Set();
    try{ const selected=new Set(JSON.parse(q.selected_item_ids)); return new Set(items.filter(i=>!selected.has(i.id)).map(i=>i.id)); }
    catch{ return new Set(); }
  };
  const [quoteExcluded,   setQuoteExcluded]   = useState(()=>excludedFromQuote(quote));
  const [showSelOnly,     setShowSelOnly]     = useState(false);
  // Customer quotation layout chooser: viewPick = callback waiting for the chosen view
  const [viewPick,        setViewPick]        = useState(null);
  const [pickView,        setPickView]        = useState(()=>{try{return {...DEFAULT_QUOTE_VIEW,...JSON.parse(localStorage.getItem("ws_quote_view")||"{}")};}catch{return {...DEFAULT_QUOTE_VIEW};}});
  const askQuoteView = cb => setViewPick(()=>cb);
  const [approvalView,    setApprovalView]    = useState(null);
  const [viewGroup,       setViewGroup]       = useState(null);    // list view: show only this work group ("" = ungrouped)   // list view: hide unticked rows
  // Re-sync on reload, job switch, or after the quote is saved (component instance is reused, no remount)
  useEffect(()=>{ setQuoteExcluded(excludedFromQuote(quote)); },[job.id,quote?.selected_item_ids]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{ if(pendingPayModal&&invoice){ setPendingPayModal(false); setPaymentModal(true); } },[invoice,pendingPayModal]); // eslint-disable-line react-hooks/exhaustive-deps

  const vehicleRecord = wsVehicles.find(v=>v.id===job.workshop_vehicle_id)||null;
  // Cylinder count remembered per vehicle (workshop_vehicles.cylinders) — set the
  // first time someone picks it for a spark plug etc., reused on every later job.
  const [cylSaved, setCylSaved] = useState({});
  const savedCyl = +(cylSaved[vehicleRecord?.id] ?? vehicleRecord?.cylinders) || 0;
  const rememberCyl = async(n)=>{
    if(!vehicleRecord?.id) return;
    setCylSaved(p=>({...p,[vehicleRecord.id]:n}));
    try{ await api.patch("workshop_vehicles","id",vehicleRecord.id,{cylinders:n}); }catch{}
  };
  const engineCyl = cylFromEngineNo(job.vehicle_make, job.engine_no||vehicleRecord?.engine_no)
    || learnedCylinders(job.vehicle_make, job.engine_no||vehicleRecord?.engine_no, wsVehicles, vehicleRecord?.id);
  const [oilSaved, setOilSaved] = useState({});
  const savedOil = +(oilSaved[vehicleRecord?.id] ?? vehicleRecord?.oil_litres) || 0;
  const engineOil = oilFromEngineNo(job.vehicle_make, job.engine_no||vehicleRecord?.engine_no)
    || learnedCylinders(job.vehicle_make, job.engine_no||vehicleRecord?.engine_no, wsVehicles, vehicleRecord?.id, "oil_litres")
    || learnedOilByModel(job.vehicle_make, vehicleRecord?.model||job.vehicle_model, job.engine_no||vehicleRecord?.engine_no, wsVehicles, vehicleRecord?.id);
  const rememberOil = async(n)=>{
    if(!vehicleRecord?.id) return;
    setOilSaved(p=>({...p,[vehicleRecord.id]:n}));
    try{ await api.patch("workshop_vehicles","id",vehicleRecord.id,{oil_litres:n}); }catch{}
  };
  const vehicleHistory = jobs.filter(j=>{
    if(j.id===job.id) return false;
    if(job.workshop_vehicle_id&&j.workshop_vehicle_id===job.workshop_vehicle_id) return true;
    const reg=(job.vehicle_reg||"").replace(/\s/g,"").toUpperCase();
    return reg&&reg===(j.vehicle_reg||"").replace(/\s/g,"").toUpperCase();
  }).sort((a,b)=>new Date(b.date_in)-new Date(a.date_in));
  const [localPhotoOverrides, setLocalPhotoOverrides] = useState({});
  const [editPhotos, setEditPhotos] = useState(false);
  const [photoWarnOpen, setPhotoWarnOpen] = useState(false);
  // 8-corner set used for panel-beater-grade damage estimates, plus the original
  // "Side" slot kept alongside so existing photos on old records stay visible.
  const VEH_PHOTO_ANGLES = [
    {field:"photo_front",       key:"front",      label:"Front"},
    {field:"photo_front_left",  key:"frontLeft",  label:"Front-Left"},
    {field:"photo_front_right", key:"frontRight", label:"Front-Right"},
    {field:"photo_left",        key:"left",       label:"Left"},
    {field:"photo_right",       key:"right",      label:"Right"},
    {field:"photo_rear",        key:"rear",       label:"Rear"},
    {field:"photo_rear_left",   key:"rearLeft",   label:"Rear-Left"},
    {field:"photo_rear_right",  key:"rearRight",  label:"Rear-Right"},
    {field:"photo_side",        key:"side",       label:"Side"},
  ];
  useEffect(()=>{
    const vr=wsVehicles.find(v=>v.id===job.workshop_vehicle_id)||null;
    if(vr&&VEH_PHOTO_ANGLES.every(a=>!vr[a.field])) setPhotoWarnOpen(true);
  },[job.workshop_vehicle_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const vehiclePhotos = wsVehicles.reduce((acc,v)=>{
    if(v.id!==job.workshop_vehicle_id) return acc;
    const out={};
    for(const a of VEH_PHOTO_ANGLES) out[a.key]=localPhotoOverrides[a.key]!==undefined ? localPhotoOverrides[a.key] : (v[a.field]||"");
    return out;
  },Object.fromEntries(VEH_PHOTO_ANGLES.map(a=>[a.key,""])));

  // ── Vehicle profile-photo AI damage check (one per angle above) ──
  const vehicleRec = wsVehicles.find(v=>v.id===job.workshop_vehicle_id)||null;
  const [localDamageOverrides, setLocalDamageOverrides] = useState({});
  const vehDamageChecks = {...(vehicleRec?.photo_damage_checks||{}), ...localDamageOverrides};
  const [vehDamageLoading, setVehDamageLoading] = useState(false);
  const [vehDamageError,   setVehDamageError]   = useState(null);
  useEffect(()=>{ setVehDamageLoading(false); setVehDamageError(null); },[photoLightbox]);

  // Lifted out of the lightbox render block so the pin-fetch effect below can
  // depend on the current photo's URL without calling a hook conditionally.
  const vehVisiblePhotos = VEH_PHOTO_ANGLES
    .map(a=>({url:vehiclePhotos[a.key],label:a.label}))
    .filter(p=>p.url);
  const vehLightboxIdx = (photoLightbox!==null&&vehVisiblePhotos.length)
    ? ((photoLightbox%vehVisiblePhotos.length)+vehVisiblePhotos.length)%vehVisiblePhotos.length : -1;
  const vehLightboxPhoto = vehLightboxIdx>=0 ? vehVisiblePhotos[vehLightboxIdx] : null;

  // ── Staff marks on the photo (click a spot, type what's needed) ──
  const [vehPhotoPins, setVehPhotoPins] = useState([]);
  const [vehPinDraft,  setVehPinDraft]  = useState(null); // {x,y,note} while composing
  useEffect(()=>{
    setVehPinDraft(null);
    if(!vehLightboxPhoto?.url){ setVehPhotoPins([]); return; }
    api.fresh("ai_damage_corrections",`photo_url=eq.${encodeURIComponent(vehLightboxPhoto.url)}&order=created_at.desc`)
      .then(r=>setVehPhotoPins(Array.isArray(r)?r:[]))
      .catch(()=>setVehPhotoPins([]));
  },[vehLightboxPhoto?.url]);

  const saveVehPin=async()=>{
    if(!vehLightboxPhoto?.url||!vehPinDraft?.note?.trim()) return;
    const rec={id:makeId("ADC"),photo_url:vehLightboxPhoto.url,x:vehPinDraft.x,y:vehPinDraft.y,note:vehPinDraft.note.trim(),created_at:new Date().toISOString()};
    try{
      await api.insert("ai_damage_corrections",rec);
      setVehPhotoPins(p=>[rec,...p]);
    }catch(e){ alert("Could not save mark: "+e.message); }
    setVehPinDraft(null);
  };
  const [vehOpenPinId, setVehOpenPinId] = useState(null);

  // Shared by both photo lightboxes: turn a mark's note into a draft job item,
  // or delete the mark outright.
  const [addedPinIds, setAddedPinIds] = useState(()=>new Set());
  const isMarkAdded=pin=>!!pin.added_to_job||addedPinIds.has(pin.id);
  const addPinToJobItems=async(pin)=>{
    if(pin.added_to_job||addedPinIds.has(pin.id)) return;
    try{
      await onSaveItem?.({job_id:job.id, type:"part", description:pin.note, qty:1, unit_price:0, total:0});
      await api.patch("ai_damage_corrections","id",pin.id,{added_to_job:true}).catch(()=>{});
      setAddedPinIds(p=>new Set(p).add(pin.id));
    }catch(e){
      alert("Could not add to quote: "+e.message);
    }
  };
  const deletePin=async(pin,onRemoved)=>{
    if(!window.confirm("Delete this mark?")) return;
    try{ await api.delete("ai_damage_corrections","id",pin.id); onRemoved(pin.id); }
    catch(e){ alert("Could not delete mark: "+e.message); }
  };

  // Workers AI's shared GPU capacity occasionally queues/times out on this
  // model size under no fault of the request - retry once with a fresh HTTP
  // request (its own full timeout budget) before giving up.
  const postDamageCheck=async(url)=>{
    let lastErr;
    for(let attempt=0;attempt<2;attempt++){
      try{
        const resp=await fetch("/api/photo-damage-check",{
          method:"POST",
          headers:{"Content-Type":"application/json","X-Shared-Secret":getSettings().worker_shared_secret||""},
          body:JSON.stringify({photoUrl:url}),
        });
        const data=await resp.json().catch(()=>null);
        if(!resp.ok||!data?.ok) throw new Error(data?.error||"Damage check failed");
        return data;
      }catch(e){ lastErr=e; }
    }
    throw lastErr;
  };

  // Auto-mark whatever the AI flagged as damaged, so its findings show up as
  // pins too (tagged source:"ai" - kept out of the few-shot feedback loop,
  // and drawn in a different color so staff can tell them apart from marks
  // they placed themselves). Clears this photo's previous AI pins first -
  // otherwise every re-check/Check-for-damage run just piles more on top,
  // since each run's per-panel position guesses aren't stable between calls.
  const createAiPins=async(url,panels,setPinsFn)=>{
    try{
      await fetch(`${SUPABASE_URL}/rest/v1/ai_damage_corrections?photo_url=eq.${encodeURIComponent(url)}&source=eq.ai`,
        {method:"DELETE",headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`}});
    }catch{ /* non-critical, continue */ }
    setPinsFn(prev=>prev.filter(p=>p.source!=="ai"));

    const candidates=(panels||[]).filter(p=>p.damaged&&typeof p.x==="number"&&typeof p.y==="number");
    for(const p of candidates){
      const rec={id:makeId("ADC"),photo_url:url,x:p.x,y:p.y,note:`${p.panel}${p.note?` — ${p.note}`:""}`,source:"ai",created_at:new Date().toISOString()};
      try{ await api.insert("ai_damage_corrections",rec); setPinsFn(prev=>[rec,...prev]); }catch{ /* non-critical, skip silently */ }
    }
  };

  const checkVehiclePhotoDamage=async(slotKey,url,force=false)=>{
    if(!url||!vehicleRec||(vehDamageChecks[slotKey]&&!force)) return;
    setVehDamageLoading(true); setVehDamageError(null);
    try{
      const data=await postDamageCheck(url);
      const entry={...data.result,checked_at:new Date().toISOString()};
      const nextChecks={...vehDamageChecks,[slotKey]:entry};
      await api.patch("workshop_vehicles","id",vehicleRec.id,{photo_damage_checks:nextChecks});
      setLocalDamageOverrides(p=>({...p,[slotKey]:entry}));
      createAiPins(url,data.result.panels,setVehPhotoPins);
    }catch(e){
      setVehDamageError(e.message||"Damage check failed");
    }finally{
      setVehDamageLoading(false);
    }
  };

  const handleVehiclePhotoChange = async (field, key, url) => {
    setLocalPhotoOverrides(p=>({...p,[key]:url}));
    const vehId = vehicleRecord?.id || job.workshop_vehicle_id;
    if(vehId) {
      try {
        await api.patch("workshop_vehicles","id",vehId,{[field]:url});
        onPatchWsVehicle?.(vehId, {[field]:url});
      }
      catch(e) { console.error("Photo save failed",e); }
    }
  };

  // ── Check-in Checklist ────────────────────────────────────────
  const [checklist,       setChecklist]       = useState({}); // { item_key: {status,note,photo_urls:[]} }
  const [checklistLoaded, setChecklistLoaded] = useState(false);
  const [clUploading,     setClUploading]     = useState({}); // { item_key: bool }
  const [clPhotoView,     setClPhotoView]     = useState(null); // {urls,startIdx} | null
  const clCamRefs = useRef({});

  const clPhotos = cl => Array.isArray(cl?.photo_urls) ? cl.photo_urls
    : (()=>{ try{return JSON.parse(cl?.photo_urls||"[]");}catch{return[];} })();

  useEffect(()=>{
    // Loads on mount rather than waiting for the Inspect popup to actually be
    // opened, so the "inspection pending" banner on this page can be accurate
    // from the moment the job is opened, not just after someone clicks Inspect.
    if(checklistLoaded) return;
    api.get("workshop_job_checklist",`job_id=eq.${job.id}`)
      .then(rows=>{
        const map={};
        (Array.isArray(rows)?rows:[]).forEach(r=>{
          const urls=Array.isArray(r.photo_urls)?r.photo_urls:(()=>{try{return JSON.parse(r.photo_urls||"[]");}catch{return[];}})();
          map[r.item_key]={status:r.status||"pending",note:r.note||"",photo_urls:urls.length?urls:(r.photo_url?[r.photo_url]:[]),id:r.id};
        });
        setChecklist(map);
        setChecklistLoaded(true);
      })
      .catch(()=>setChecklistLoaded(true));
  },[checklistLoaded,job.id]);

  const saveChecklistItem=async(key,patch)=>{
    const current=checklist[key]||{status:"pending",note:"",photo_urls:[]};
    const updated={...current,...patch};
    setChecklist(p=>({...p,[key]:updated}));
    try{
      const id=updated.id||makeId("CL");
      const urls=updated.photo_urls||[];
      const rec={id,job_id:job.id,item_key:key,status:updated.status,note:updated.note||"",photo_urls:urls,photo_url:urls[0]||""};
      await api.upsert("workshop_job_checklist",rec);
      if(!updated.id) setChecklist(p=>({...p,[key]:{...updated,id}}));
      onChecklistSaved?.(job.id,key,updated.status);
    }catch(e){ console.error("Checklist save error:",e); alert("Save failed — make sure the workshop_job_checklist table exists in Supabase."); }
  };

  const uploadChecklistPhoto=async(key,dataUrl)=>{
    setClUploading(p=>({...p,[key]:true}));
    try{
      const blob=await new Promise((res,rej)=>{
        const img=new Image();
        img.onload=()=>{
          const MAX=1200; const canvas=document.createElement("canvas");
          let w=img.width,h=img.height;
          if(w>MAX||h>MAX){const r=Math.min(MAX/w,MAX/h);w=Math.round(w*r);h=Math.round(h*r);}
          canvas.width=w;canvas.height=h;
          canvas.getContext("2d").drawImage(img,0,0,w,h);
          canvas.toBlob(b=>b?res(b):rej(new Error("toBlob failed")),"image/jpeg",0.85);
        };
        img.onerror=rej; img.src=dataUrl;
      });
      const now=new Date(); const pad2=n=>String(n).padStart(2,"0");
      const ts=`${now.getFullYear()}${pad2(now.getMonth()+1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}_${Math.random().toString(36).slice(2,6)}`;
      const reg=(job.vehicle_reg||"REG").replace(/[\s/\\]/g,"_").toUpperCase();
      const path=`checklist/${reg}/${ts}_${key}.jpg`;
      const url=await uploadToStorage("cars_parts",path,blob);
      const existing=clPhotos(checklist[key]);
      await saveChecklistItem(key,{photo_urls:[...existing,url]});
    }catch(e){ alert("Upload error: "+e.message); }
    finally{ setClUploading(p=>({...p,[key]:false})); }
  };

  const removeChecklistPhoto=(key,url)=>{
    if(!window.confirm("Delete this photo? You can take a new one after.")) return;
    const remaining=clPhotos(checklist[key]).filter(u=>u!==url);
    saveChecklistItem(key,{photo_urls:remaining});
    deleteFromStorage(url); // best-effort cleanup of the stored file
  };

  // ── Removed / Old Parts (taken off the car during the job) ─────
  const [removedParts,       setRemovedParts]       = useState([]); // [{id,part_name,note,photo_urls}]
  const [removedPartsLoaded, setRemovedPartsLoaded] = useState(false);
  const [newRpName,          setNewRpName]          = useState("");
  const [rpUploading,        setRpUploading]        = useState({}); // {rp_id: bool}
  const [rpPhotoView,        setRpPhotoView]        = useState(null); // {urls,startIdx} | null
  const rpCamRefs = useRef({});

  useEffect(()=>{
    if(removedPartsLoaded) return;
    api.get("workshop_job_removed_parts",`job_id=eq.${job.id}&order=created_at.asc`)
      .then(rows=>{ setRemovedParts(Array.isArray(rows)?rows:[]); setRemovedPartsLoaded(true); })
      .catch(()=>setRemovedPartsLoaded(true));
  },[removedPartsLoaded,job.id]);

  const addRemovedPart=async()=>{
    const name=newRpName.trim();
    if(!name) return;
    const rec={id:makeId("RP"),job_id:job.id,part_name:name,note:"",photo_urls:[],created_at:new Date().toISOString()};
    setRemovedParts(p=>[...p,rec]);
    setNewRpName("");
    try{ await api.upsert("workshop_job_removed_parts",rec); }
    catch(e){ console.error("Removed part save error:",e); alert("Save failed — make sure the workshop_job_removed_parts table exists in Supabase."); }
  };

  const saveRemovedPartField=async(id,patch)=>{
    setRemovedParts(p=>p.map(r=>r.id===id?{...r,...patch}:r));
    try{ await api.patch("workshop_job_removed_parts","id",id,patch); }
    catch(e){ console.error("Removed part save error:",e); }
  };

  const deleteRemovedPart=async(rp)=>{
    if(!window.confirm(`Remove "${rp.part_name}" from the list? This deletes its photos too.`)) return;
    setRemovedParts(p=>p.filter(r=>r.id!==rp.id));
    try{ await api.delete("workshop_job_removed_parts","id",rp.id); }
    catch(e){ console.error("Removed part delete error:",e); }
    (rp.photo_urls||[]).forEach(u=>deleteFromStorage(u));
  };

  const uploadRemovedPartPhoto=async(rp,dataUrl)=>{
    setRpUploading(p=>({...p,[rp.id]:true}));
    try{
      const blob=await new Promise((res,rej)=>{
        const img=new Image();
        img.onload=()=>{
          const MAX=1200; const canvas=document.createElement("canvas");
          let w=img.width,h=img.height;
          if(w>MAX||h>MAX){const r=Math.min(MAX/w,MAX/h);w=Math.round(w*r);h=Math.round(h*r);}
          canvas.width=w;canvas.height=h;
          canvas.getContext("2d").drawImage(img,0,0,w,h);
          canvas.toBlob(b=>b?res(b):rej(new Error("toBlob failed")),"image/jpeg",0.85);
        };
        img.onerror=rej; img.src=dataUrl;
      });
      const now=new Date(); const pad2=n=>String(n).padStart(2,"0");
      const ts=`${now.getFullYear()}${pad2(now.getMonth()+1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}_${Math.random().toString(36).slice(2,6)}`;
      const reg=(job.vehicle_reg||"REG").replace(/[\s/\\]/g,"_").toUpperCase();
      const path=`removed-parts/${reg}/${ts}_${rp.id}.jpg`;
      const url=await uploadToStorage("cars_parts",path,blob);
      await saveRemovedPartField(rp.id,{photo_urls:[...(rp.photo_urls||[]),url]});
    }catch(e){ alert("Upload error: "+e.message); }
    finally{ setRpUploading(p=>({...p,[rp.id]:false})); }
  };

  const removeRemovedPartPhoto=(rp,url)=>{
    if(!window.confirm("Delete this photo?")) return;
    saveRemovedPartField(rp.id,{photo_urls:(rp.photo_urls||[]).filter(u=>u!==url)});
    deleteFromStorage(url);
  };

  // ── Other Damage (freeform items found during inspection — as many as needed) ──
  const [otherDamage,       setOtherDamage]       = useState([]); // [{id,description,note,photo_urls}]
  const [otherDamageLoaded, setOtherDamageLoaded] = useState(false);
  const [newOdDesc,         setNewOdDesc]         = useState("");
  const [odUploading,       setOdUploading]       = useState({}); // {od_id: bool}
  const [odPhotoView,       setOdPhotoView]       = useState(null); // {urls,startIdx} | null
  const odCamRefs = useRef({});

  useEffect(()=>{
    if(otherDamageLoaded) return;
    api.get("workshop_job_other_damage",`job_id=eq.${job.id}&order=created_at.asc`)
      .then(rows=>{ setOtherDamage(Array.isArray(rows)?rows:[]); setOtherDamageLoaded(true); })
      .catch(()=>setOtherDamageLoaded(true));
  },[otherDamageLoaded,job.id]);

  const addOtherDamage=async()=>{
    const description=newOdDesc.trim();
    if(!description) return;
    const rec={id:makeId("OD"),job_id:job.id,description,note:"",photo_urls:[],created_at:new Date().toISOString()};
    setOtherDamage(p=>[...p,rec]);
    setNewOdDesc("");
    try{ await api.upsert("workshop_job_other_damage",rec); }
    catch(e){ console.error("Other damage save error:",e); alert("Save failed — make sure the workshop_job_other_damage table exists in Supabase."); }
  };

  const saveOtherDamageField=async(id,patch)=>{
    setOtherDamage(p=>p.map(r=>r.id===id?{...r,...patch}:r));
    try{ await api.patch("workshop_job_other_damage","id",id,patch); }
    catch(e){ console.error("Other damage save error:",e); }
  };

  const deleteOtherDamage=async(od)=>{
    if(!window.confirm(`Remove "${od.description}" from the list? This deletes its photos too.`)) return;
    setOtherDamage(p=>p.filter(r=>r.id!==od.id));
    try{ await api.delete("workshop_job_other_damage","id",od.id); }
    catch(e){ console.error("Other damage delete error:",e); }
    (od.photo_urls||[]).forEach(u=>deleteFromStorage(u));
  };

  const uploadOtherDamagePhoto=async(od,dataUrl)=>{
    setOdUploading(p=>({...p,[od.id]:true}));
    try{
      const blob=await new Promise((res,rej)=>{
        const img=new Image();
        img.onload=()=>{
          const MAX=1200; const canvas=document.createElement("canvas");
          let w=img.width,h=img.height;
          if(w>MAX||h>MAX){const r=Math.min(MAX/w,MAX/h);w=Math.round(w*r);h=Math.round(h*r);}
          canvas.width=w;canvas.height=h;
          canvas.getContext("2d").drawImage(img,0,0,w,h);
          canvas.toBlob(b=>b?res(b):rej(new Error("toBlob failed")),"image/jpeg",0.85);
        };
        img.onerror=rej; img.src=dataUrl;
      });
      const now=new Date(); const pad2=n=>String(n).padStart(2,"0");
      const ts=`${now.getFullYear()}${pad2(now.getMonth()+1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}_${Math.random().toString(36).slice(2,6)}`;
      const reg=(job.vehicle_reg||"REG").replace(/[\s/\\]/g,"_").toUpperCase();
      const path=`other-damage/${reg}/${ts}_${od.id}.jpg`;
      const url=await uploadToStorage("cars_parts",path,blob);
      await saveOtherDamageField(od.id,{photo_urls:[...(od.photo_urls||[]),url]});
    }catch(e){ alert("Upload error: "+e.message); }
    finally{ setOdUploading(p=>({...p,[od.id]:false})); }
  };

  const removeOtherDamagePhoto=(od,url)=>{
    if(!window.confirm("Delete this photo?")) return;
    saveOtherDamageField(od.id,{photo_urls:(od.photo_urls||[]).filter(u=>u!==url)});
    deleteFromStorage(url);
  };

  // ── Job documents ─────────────────────────────────────────────
  const [jobDocs,       setJobDocs]       = useState([]);
  const [docName,       setDocName]       = useState("");
  const [docNotes,      setDocNotes]      = useState("");
  const [docFile,       setDocFile]       = useState(null);
  const [docPreview,    setDocPreview]    = useState(null);
  const [docUploading,  setDocUploading]  = useState(false);
  const [viewDocImg,    setViewDocImg]    = useState(null);
  const docFileRef = useRef(null);

  useEffect(()=>{
    api.get("workshop_documents",`job_id=eq.${job.id}&order=uploaded_at.desc`)
      .then(r=>setJobDocs(Array.isArray(r)?r:[]))
      .catch(()=>setJobDocs([]));
  },[job.id]);

  const handleDocFile=e=>{
    const f=e.target.files?.[0]; if(!f) return;
    setDocFile(f);
    setDocName(prev=>prev||f.name.replace(/\.[^.]+$/,""));
    if(f.type.startsWith("image/")){
      const r=new FileReader(); r.onload=ev=>setDocPreview(ev.target.result); r.readAsDataURL(f);
    } else { setDocPreview(null); }
  };

  const uploadJobDoc=async()=>{
    if(!docFile){alert("Choose a file first");return;}
    if(!docName.trim()){alert("Enter a document name");return;}
    setDocUploading(true);
    try{
      const isPdf=docFile.type==="application/pdf";
      let blob,mimeType,filename;
      const safeName=docName.trim().replace(/\s+/g,"_").replace(/[^a-zA-Z0-9_-]/g,"");
      if(isPdf){
        blob=docFile; mimeType="application/pdf"; filename=`${safeName}_${Date.now()}.pdf`;
      } else {
        blob=await new Promise((res,rej)=>{
          const img=new Image();
          img.onload=()=>{
            const MAX=1600; const canvas=document.createElement("canvas");
            let w=img.width,h=img.height;
            if(w>MAX||h>MAX){const r=Math.min(MAX/w,MAX/h);w=Math.round(w*r);h=Math.round(h*r);}
            canvas.width=w;canvas.height=h;
            canvas.getContext("2d").drawImage(img,0,0,w,h);
            canvas.toBlob(b=>b?res(b):rej(new Error("toBlob failed")),"image/jpeg",0.88);
          };
          img.onerror=rej; img.src=docPreview;
        });
        mimeType="image/jpeg"; filename=`${safeName}_${Date.now()}.jpg`;
      }
      const reg=(job.vehicle_reg||"REG").replace(/[\s/\\]/g,"_").toUpperCase();
      const path=`documents/${reg}/${filename}`;
      const fileUrl=await uploadToStorage("cars_parts",path,blob,mimeType);
      const rec={
        id:makeId("WSD"),job_id:job.id,workshop_id:job.workshop_id||null,customer_id:job.workshop_customer_id||null,
        name:docName.trim(),notes:docNotes.trim()||null,
        file_url:fileUrl,file_type:isPdf?"pdf":"image",mime_type:mimeType,filename,
        uploaded_at:new Date().toISOString(),
      };
      const saved=await api.insert("workshop_documents",rec);
      if(saved&&!Array.isArray(saved)&&saved.message) throw new Error(saved.message);
      setJobDocs(p=>[rec,...p]);
      setDocName(""); setDocNotes(""); setDocFile(null); setDocPreview(null);
      if(docFileRef.current) docFileRef.current.value="";
    }catch(e){alert("Upload failed: "+e.message);}
    finally{setDocUploading(false);}
  };

  const deleteJobDoc=async(id)=>{
    await api.delete("workshop_documents","id",id);
    setJobDocs(p=>p.filter(d=>d.id!==id));
  };
  const [editDocId,setEditDocId]=useState(null);
  const [editDocVal,setEditDocVal]=useState({name:"",notes:""});
  const saveDocEdit=async()=>{
    if(!editDocVal.name.trim()){alert("Name required");return;}
    await api.patch("workshop_documents","id",editDocId,{name:editDocVal.name.trim(),notes:editDocVal.notes.trim()||null});
    setJobDocs(p=>p.map(d=>d.id===editDocId?{...d,name:editDocVal.name.trim(),notes:editDocVal.notes.trim()||null}:d));
    setEditDocId(null);
  };

  // ── Job photos ────────────────────────────────────────────────
  const [savedPhotos,   setSavedPhotos]   = useState([]);      // from DB
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [uploadPhotos,  setUploadPhotos]  = useState([]);      // in-progress uploads
  const [viewPhoto,     setViewPhoto]     = useState(null);    // full-screen preview (whole photo record)
  const [damageCheckLoading, setDamageCheckLoading] = useState(false);
  const [damageCheckError,   setDamageCheckError]   = useState(null);
  const jobPhotoCamRef = useRef(null);
  const jobPhotoGalRef = useRef(null);
  const jobPhotoCounter = useRef(0);

  // ── All marks across this job's photos, for picking into a quotation ──
  const [quoteMarks, setQuoteMarks] = useState([]);
  const [selectedMarkIds, setSelectedMarkIds] = useState(()=>new Set());
  useEffect(()=>{
    // Refetch whenever the quote popup is open and no photo lightbox is
    // currently up - i.e. on open, and again each time staff finish marking
    // a photo and close it, so newly added marks show up without a manual
    // refresh.
    if(!quotePopup||photoLightbox!==null||viewPhoto) return;
    const urls=[...Object.values(vehiclePhotos),...savedPhotos.map(p=>p.url)].filter(Boolean);
    if(!urls.length){ setQuoteMarks([]); return; }
    // Percent-encode each URL individually (Drive photo URLs contain &/? that
    // would otherwise be misread as query-string structure once embedded raw
    // into the in.() list) - PostgREST decodes each value back before matching.
    const inList=urls.map(u=>encodeURIComponent(u)).join(",");
    api.fresh("ai_damage_corrections",`photo_url=in.(${inList})&order=created_at.desc`)
      .then(r=>setQuoteMarks(Array.isArray(r)?r:[]))
      .catch(()=>setQuoteMarks([]));
  },[quotePopup,photoLightbox,viewPhoto]);

  const toggleMarkSelected=(id)=>{
    setSelectedMarkIds(p=>{ const n=new Set(p); if(n.has(id))n.delete(id);else n.add(id); return n; });
  };
  const addSelectedMarksToQuote=async()=>{
    for(const m of quoteMarks.filter(m=>selectedMarkIds.has(m.id)&&!m.added_to_job&&!addedPinIds.has(m.id))){
      try{
        await onSaveItem?.({job_id:job.id, type:"part", description:m.note, qty:1, unit_price:0, total:0});
        await api.patch("ai_damage_corrections","id",m.id,{added_to_job:true}).catch(()=>{});
        setAddedPinIds(p=>new Set(p).add(m.id));
      }catch(e){
        alert("Could not add to quote: "+e.message);
      }
    }
    setSelectedMarkIds(new Set());
  };

  // Reset per-photo AI-check UI state whenever the open photo changes
  useEffect(()=>{
    setDamageCheckLoading(false);
    setDamageCheckError(null);
  },[viewPhoto?.id]);

  // ── Staff marks on the job photo (click a spot, type what's needed) ──
  const [jobPhotoPins, setJobPhotoPins] = useState([]);
  const [jobPinDraft,  setJobPinDraft]  = useState(null); // {x,y,note} while composing
  useEffect(()=>{
    setJobPinDraft(null);
    if(!viewPhoto?.url){ setJobPhotoPins([]); return; }
    api.fresh("ai_damage_corrections",`photo_url=eq.${encodeURIComponent(viewPhoto.url)}&order=created_at.desc`)
      .then(r=>setJobPhotoPins(Array.isArray(r)?r:[]))
      .catch(()=>setJobPhotoPins([]));
  },[viewPhoto?.url]);

  const saveJobPin=async()=>{
    if(!viewPhoto?.url||!jobPinDraft?.note?.trim()) return;
    const rec={id:makeId("ADC"),photo_url:viewPhoto.url,x:jobPinDraft.x,y:jobPinDraft.y,note:jobPinDraft.note.trim(),created_at:new Date().toISOString()};
    try{
      await api.insert("ai_damage_corrections",rec);
      setJobPhotoPins(p=>[rec,...p]);
    }catch(e){ alert("Could not save mark: "+e.message); }
    setJobPinDraft(null);
  };
  const [jobOpenPinId, setJobOpenPinId] = useState(null);

  const checkPhotoDamage=async(photo,force=false)=>{
    if(!photo||(photo.ai_damage_check&&!force)) return;
    setDamageCheckLoading(true); setDamageCheckError(null);
    try{
      const data=await postDamageCheck(photo.url);
      const now=new Date().toISOString();
      await api.patch("workshop_job_photos","id",photo.id,{ai_damage_check:data.result,ai_damage_checked_at:now});
      setSavedPhotos(p=>p.map(x=>x.id===photo.id?{...x,ai_damage_check:data.result,ai_damage_checked_at:now}:x));
      setViewPhoto(prev=>prev&&prev.id===photo.id?{...prev,ai_damage_check:data.result,ai_damage_checked_at:now}:prev);
      createAiPins(photo.url,data.result.panels,setJobPhotoPins);
    }catch(e){
      setDamageCheckError(e.message||"Damage check failed");
    }finally{
      setDamageCheckLoading(false);
    }
  };

  // Load saved photos from DB when job changes
  useEffect(()=>{
    setLoadingPhotos(true);
    api.get("workshop_job_photos",`job_id=eq.${job.id}&order=created_at.asc`)
      .then(r=>{ setSavedPhotos(Array.isArray(r)?r:[]); })
      .catch(()=>{ setSavedPhotos([]); })
      .finally(()=>setLoadingPhotos(false));
  },[job.id]);

  const uploadJobPhoto=async(uploadId,dataUrl)=>{
    const SCRIPT_URL=
      (window._VEHICLE_SCRIPT_URL&&window._VEHICLE_SCRIPT_URL.trim())||
      (window._APPS_SCRIPT_URL&&window._APPS_SCRIPT_URL.trim())||"";
    const setUploadStatus=(s,extra={})=>setUploadPhotos(p=>p.map(x=>x.id===uploadId?{...x,status:s,...extra}:x));
    if(!SCRIPT_URL){ setUploadStatus("error",{error:"No Script URL in Settings"}); return; }
    setUploadStatus("uploading");
    try{
      // resize to max 1600px
      const base64=await new Promise((res,rej)=>{
        const img=new Image();
        img.onload=()=>{
          const MAX=1600; const canvas=document.createElement("canvas");
          let w=img.width,h=img.height;
          if(w>MAX||h>MAX){const r=Math.min(MAX/w,MAX/h);w=Math.round(w*r);h=Math.round(h*r);}
          canvas.width=w;canvas.height=h;
          canvas.getContext("2d").drawImage(img,0,0,w,h);
          res(canvas.toDataURL("image/jpeg",0.88));
        };
        img.onerror=rej; img.src=dataUrl;
      });
      const now=new Date();
      const pad2=n=>String(n).padStart(2,"0");
      const dateStr=`${now.getFullYear()}-${pad2(now.getMonth()+1)}-${pad2(now.getDate())}`;
      const timeStr=`${pad2(now.getHours())}-${pad2(now.getMinutes())}-${pad2(now.getSeconds())}`;
      const reg=(job.vehicle_reg||"REG").replace(/\s/g,"").toUpperCase();
      const folderPath=`Tim_Car_Phot/${reg}/${dateStr}`;
      const n=String(uploadId).padStart(3,"0");
      const filename=`${dateStr.replace(/-/g,"")}_${timeStr.replace(/-/g,"")}_${n}.jpg`;
      const resp=await fetch(SCRIPT_URL,{method:"POST",body:JSON.stringify({action:"upload",image:base64,filename,mimeType:"image/jpeg",folderPath})});
      const result=await resp.json();
      if(result.success){
        // Save URL to DB
        const rec={id:makeId("PH"),job_id:job.id,url:result.url,folder_path:folderPath};
        const dbRes=await api.insert("workshop_job_photos",rec);
        if(dbRes&&!Array.isArray(dbRes)&&dbRes.code){
          throw new Error(`DB save failed: ${dbRes.message||dbRes.code}`);
        }
        setSavedPhotos(p=>[...p,rec]);
        setUploadStatus("done",{url:result.url});
      } else {
        setUploadStatus("error",{error:result.error||"Upload failed"});
      }
    }catch(e){
      setUploadStatus("error",{error:e.message});
    }
  };

  const handleJobPhotoFile=(e)=>{
    const files=Array.from(e.target.files||[]);
    const fromCamera=e.target===jobPhotoCamRef.current;
    e.target.value="";
    if(!files.length) return;
    const reg=(job?.vehicle_reg||"photo").replace(/\s/g,"").toUpperCase();
    files.forEach(file=>{
      const isImage = file.type.startsWith("image/") || file.type==="" ||
        /\.(jpg|jpeg|png|gif|webp|heic|heif|bmp|tiff?)$/i.test(file.name);
      if(!isImage) return;
      jobPhotoCounter.current+=1;
      const uid=jobPhotoCounter.current;
      if(fromCamera){
        const bUrl=URL.createObjectURL(file);
        const a=document.createElement("a");
        a.href=bUrl; a.download=`Job_${reg}_${uid}.jpg`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(()=>URL.revokeObjectURL(bUrl),5000);
      }
      const fr=new FileReader();
      fr.onload=ev=>{
        const dataUrl=ev.target.result;
        setUploadPhotos(p=>[...p,{id:uid,dataUrl,status:"pending",url:null,error:null}]);
        uploadJobPhoto(uid,dataUrl);
      };
      fr.readAsDataURL(file);
    });
  };

  const deleteJobPhoto=async(photoId)=>{
    if(!confirm("Delete this photo?")) return;
    await api.delete("workshop_job_photos","id",photoId);
    setSavedPhotos(p=>p.filter(x=>x.id!==photoId));
  };

  const pasteJobPhoto=async()=>{
    try{
      const items=await navigator.clipboard.read();
      let found=false;
      for(const item of items){
        const imgType=item.types.find(t=>t.startsWith("image/"));
        if(!imgType) continue;
        found=true;
        const blob=await item.getType(imgType);
        const fr=new FileReader();
        fr.onload=ev=>{
          jobPhotoCounter.current+=1;
          const uid=jobPhotoCounter.current;
          setUploadPhotos(p=>[...p,{id:uid,dataUrl:ev.target.result,status:"pending",url:null,error:null}]);
          uploadJobPhoto(uid,ev.target.result);
        };
        fr.readAsDataURL(blob);
      }
      if(!found) alert("No image found in clipboard — copy an image first then paste.");
    }catch{
      alert("Clipboard access denied. Allow clipboard permission in your browser and try again.");
    }
  };

  const subtotal = items.reduce((s,i)=>s+(+i.total||0),0);
  const tax      = settings.vat_number ? subtotal*(settings.tax_rate||0)/100 : 0;
  const total    = subtotal+tax;
  const quoteItems    = items.filter(i=>!quoteExcluded.has(i.id));
  const quoteSubtotal = quoteItems.reduce((s,i)=>s+(+i.total||0),0);
  const quoteTax      = settings.vat_number ? quoteSubtotal*(settings.tax_rate||0)/100 : 0;
  const quoteTotal    = quoteSubtotal+quoteTax;

  const JOB_STATUSES = ["Pending","Checkup","In Progress","Quoting","Ordered","Done","Delivered"];
  const ST_COLOR = {"Pending":"var(--blue)","Checkup":"#38bdf8","In Progress":"var(--yellow)","Quoting":"var(--purple)","Ordered":"#818cf8","Done":"var(--green)","Delivered":"var(--text3)"};

  // VIN search lookup helper
  const catcarSlug=(make)=>{
    const m=(make||"").toLowerCase().replace(/[-\s]+/g,"");
    const map={mercedesbenz:"mercedes",mercedes:"mercedes",smart:"mercedes",vw:"audivw",volkswagen:"audivw",audi:"audivw",landrover:"land-rover",rangerover:"land-rover",alfaromeo:"alfa-romeo",mini:"bmw",rollsroyce:"bmw","rolls-royce":"bmw"};
    const slug=map[m]||(make||"").toLowerCase().replace(/\s+/g,"-");
    return slug;
  };
  const catcarHref=job.vin
    ? (job.vehicle_make
        ? `https://catcar.info/${catcarSlug(job.vehicle_make)}/?lang=en&vin=${encodeURIComponent(job.vin)}`
        : `https://catcar.info/?lang=en&vin=${encodeURIComponent(job.vin)}`)
    : null;
  const nemigaHref = job.vin ? nemigaVinUrl(job.vin, job.vehicle_make || decodeVin(job.vin)?.make) : null;
  const vinSearchLinks = job.vin ? [
    {label:"Google AI", icon:"🔎", color:"#4285F4",       bg:"rgba(66,133,244,.12)",  href:`https://www.google.com/search?udm=50&q=${encodeURIComponent(job.vin+" what year make model")}`},
    ...(catcarHref?[{label:"CatCar ⚡", icon:"🐱", color:"#ff7a2e",       bg:"rgba(255,122,46,.13)",  href:catcarHref}]:[]),
    {label:"Nemiga",    icon:"🗂️", color:"#14b8a6",       bg:"rgba(20,184,166,.12)",  href:nemigaHref},
    {label:"7zap",      icon:"🔩", color:"var(--blue)",   bg:"rgba(96,165,250,.13)",  href:"https://7zap.com/en/vin-decoder/", copyVin:true},
    {label:"PartsOuq",  icon:"🔩", color:"var(--blue)",   bg:"rgba(96,165,250,.13)",  href:`https://partsouq.com/en/search/all?q=${encodeURIComponent(job.vin)}`},
    ...(isChineseVin(job.vin)?[{label:"ChinaCarMart",icon:"🇨🇳", color:"#dc2626", bg:"rgba(220,38,38,.13)", href:CHINACARMART_URL, copyVin:true}]:[]),
    {label:"Megazip",   icon:"🧩", color:"#f43f5e",       bg:"rgba(244,63,94,.13)",   href:`https://www.megazip.net/search?q=${encodeURIComponent(job.vin)}`},
    {label:"RealOEM",   icon:"🚗", color:"var(--green)",  bg:"rgba(52,211,153,.13)",  href:`https://www.realoem.com/bmw/enUS/select?vin=${encodeURIComponent(job.vin)}`},
    {label:"VIN Decode",icon:"🔎", color:"var(--yellow)", bg:"rgba(251,191,36,.13)",  href:`https://www.vindecoderz.com/EN/check-lookup/${encodeURIComponent(job.vin)}`},
    {label:"17VIN",     icon:"🆔", color:"var(--text2)",  bg:"rgba(148,163,184,.13)", href:`https://en.17vin.com/vin/${encodeURIComponent(job.vin)}`},
    {label:"DecodeThis",icon:"🧬", color:"#a78bfa",       bg:"rgba(167,139,250,.13)", href:`https://decodethis.com/web/vin/${encodeURIComponent(job.vin)}`},
    {label:"Willard 🔋",icon:"🔋", color:"#ef4444",       bg:"rgba(220,38,38,.11)",   href:"https://willard.co.za/battery-selection-tool/"},
    {label:"VARTA 🔋",  icon:"⚡", color:"#6366f1",       bg:"rgba(99,102,241,.11)",  href:"https://www.varta-automotive.com/battery-finder"},
    {label:"Safeline",  icon:"🛑", color:"#dc2626",       bg:"rgba(220,38,38,.09)",   href:"https://safelinebrakes.co.za/"},
  ] : [];

  return (
    <div className="fu">
      {/* ── Vehicle header card ── */}
      <div style={{display:"flex",background:"var(--surface)",border:"1px solid var(--border)",borderRadius:"12px 12px 0 0",borderBottom:"none",overflow:"hidden",minHeight:130,position:"relative"}}>
        {/* Photo */}
        <div style={{width:130,flexShrink:0,position:"relative",background:"var(--surface2)",overflow:"hidden",cursor:vehiclePhotos.front?"pointer":"default"}}
          onClick={vehiclePhotos.front?()=>setPhotoLightbox(0):undefined}>
          {vehiclePhotos.front ? (
            <img src={toImgUrl(vehiclePhotos.front)} alt="vehicle"
              style={{width:"100%",height:"100%",objectFit:"cover",display:"block"}}
              referrerPolicy="no-referrer"
              onError={e=>{e.target.style.display="none";}}/>
          ) : (
            <div style={{height:"100%",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:5}}>
              <svg width="48" height="28" viewBox="0 0 38 22" fill="none" xmlns="http://www.w3.org/2000/svg" style={{opacity:.18}}>
                <rect x="1" y="9" width="36" height="11" rx="3" fill="currentColor"/>
                <path d="M7 9L11 2h16l4 7" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                <circle cx="9" cy="19" r="3" fill="var(--surface2)" stroke="currentColor" strokeWidth="1.5"/>
                <circle cx="29" cy="19" r="3" fill="var(--surface2)" stroke="currentColor" strokeWidth="1.5"/>
              </svg>
            </div>
          )}
          <div style={{position:"absolute",bottom:0,left:0,right:0,background:"rgba(0,0,0,.55)",padding:"4px 0",textAlign:"center"}}>
            <span style={{fontSize:10,fontWeight:700,color:"#fff",letterSpacing:".05em"}}>Front</span>
          </div>
        </div>
        {/* Info grid */}
        <div style={{flex:1,padding:"10px 14px",display:"flex",flexDirection:"column",justifyContent:"space-between",gap:4}}>
          {/* Row 1: customer name */}
          <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:6}}>
            <div style={{flex:1,minWidth:0}}>
              {job.customer_name&&(
                <div style={{fontSize:15,fontWeight:800,color:"var(--text)",lineHeight:1.2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                  👤 {job.customer_name}
                </div>
              )}
              {!wsId&&job.workshop_id&&(
                <div style={{marginTop:2}}>
                  <span style={{display:"inline-block",fontSize:10,fontWeight:700,color:"#ff7a2e",background:"rgba(255,154,92,.12)",border:"1px solid rgba(255,154,92,.25)",borderRadius:99,padding:"1px 8px",letterSpacing:".02em"}}>
                    🏪 {wsProfiles.find(p=>p.id===job.workshop_id)?.name||job.workshop_id}
                  </span>
                </div>
              )}
            </div>
          </div>
          {/* Row 2: plate + job number */}
          <div style={{display:"flex",alignItems:"flex-end",justifyContent:"space-between",gap:6,flexWrap:"wrap",rowGap:4}}>
            <div>
              <div style={{fontSize:9,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".08em",marginBottom:1}}>🚗 Plate</div>
              <div style={{fontFamily:"DM Mono,monospace",fontWeight:800,fontSize:20,color:"#ff7a2e",letterSpacing:".04em",lineHeight:1.1}}>{job.vehicle_reg||"—"}</div>
            </div>
            <div style={{textAlign:"right"}}>
              <div style={{fontSize:9,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".08em",marginBottom:1}}>Job #</div>
              <div style={{fontFamily:"DM Mono,monospace",fontWeight:800,fontSize:16,color:"#6366f1",letterSpacing:".01em",lineHeight:1.1}}>{(job.id||"").replace(/^JOB-/i,"")}</div>
            </div>
          </div>
          <div>
            <div style={{fontSize:9,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".08em",marginBottom:1}}>Make / Model</div>
            <div style={{fontWeight:700,fontSize:14,color:"var(--text)",lineHeight:1.3}}>{[job.vehicle_make,resolvedVehicleModel].filter(Boolean).join(" ")||"—"}</div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:6,marginTop:4}}>
            <div style={{flex:1,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",fontSize:12,fontWeight:600,color:"var(--text2)"}}>
              {mileageEdit?(
                <span style={{display:"flex",alignItems:"center",gap:4}}>
                  <input type="number" min="0" autoFocus value={mileageVal} onChange={e=>setMileageVal(e.target.value)}
                    style={{width:90,fontSize:12,padding:"2px 6px",borderRadius:5,border:"1px solid var(--border)",background:"var(--surface)",color:"var(--text)"}}/>
                  <button disabled={savingMileage} onClick={async()=>{setSavingMileage(true);await onSaveJob({...job,mileage:mileageVal?+mileageVal:null});
                    // keep a pending Car Sales offer for this car in step with the corrected km
                    if(buyoutOffer?.id){ const km=mileageVal?+mileageVal:null; api.patch("car_sales_listings","id",buyoutOffer.id,{mileage:km}).catch(()=>{}); }
                    setSavingMileage(false);setMileageEdit(false);}}
                    style={{fontSize:11,padding:"2px 8px",background:"var(--accent)",color:"#fff",border:"none",borderRadius:5,cursor:"pointer",fontWeight:700}}>
                    {savingMileage?"...":"💾"}
                  </button>
                  <button onClick={()=>{setMileageVal(job.mileage||"");setMileageEdit(false);}}
                    style={{fontSize:11,padding:"2px 8px",background:"transparent",border:"1px solid var(--border)",borderRadius:5,cursor:"pointer",color:"var(--text3)"}}>
                    ✕
                  </button>
                </span>
              ):(<>
                <span onClick={()=>{setMileageVal(job.mileage||"");setMileageEdit(true);}} style={{cursor:"pointer"}} title="Edit mileage">
                  🛣️ {job.mileage?`${(+job.mileage).toLocaleString()} km`:"Add mileage"} ✎
                </span>
                {job.mileage&&job.date_in&&<span style={{opacity:.35}}>·</span>}
              </>)}
              {!mileageEdit&&job.date_in&&<span>📅 {job.date_in}</span>}
            </div>
            <button onClick={()=>setServiceHistModal(true)}
              style={{flexShrink:0,display:"flex",alignItems:"center",gap:4,
                padding:"4px 8px",background:"var(--surface2)",border:"1px solid var(--border)",
                borderRadius:7,cursor:"pointer",color:"var(--text3)",fontSize:11,fontWeight:700,whiteSpace:"nowrap"}}>
              📋 {vehicleHistory.length>0?vehicleHistory.length+" visits":"History"}
            </button>
          </div>
          {/* ── Online booking date — editable, visible without scrolling ── */}
          {sourceBooking&&(
            <div style={{display:"flex",alignItems:"center",gap:6,marginTop:6,flexWrap:"wrap"}}>
              {editingBkDate ? (
                <input type="date" autoFocus defaultValue={sourceBooking.preferred_date||""}
                  style={{padding:"3px 7px",border:"1px solid var(--border)",borderRadius:6,background:"var(--surface)",color:"var(--text1)",fontSize:12}}
                  onBlur={async e=>{
                    const v=e.target.value;
                    setEditingBkDate(false);
                    if(v===(sourceBooking.preferred_date||"")) return;
                    await rescheduleSourceBooking(v);
                    if(sourceBooking.customer_phone&&window.confirm(`Notify ${sourceBooking.customer_name||"the customer"} of the new date via WhatsApp?`)){
                      window.open(bookingWaLink(`Hi ${(sourceBooking.customer_name||"").split(" ")[0]||"there"}, your booking for ${sourceBooking.vehicle_reg||job.vehicle_reg||""} has been moved${v?` to ${v}`:""}. Please let us know if this works for you.`),"_blank");
                    }
                  }}/>
              ) : (
                <span style={{fontSize:12,fontWeight:700,color:"var(--blue)",cursor:"pointer"}}
                  onClick={()=>setEditingBkDate(true)}>
                  🌐 {sourceBooking.preferred_date?`Booked: ${sourceBooking.preferred_date}`:"No preferred date selected"} ✏️
                </span>
              )}
              {sourceBooking.customer_phone&&<>
                <a href={`tel:${sourceBooking.customer_phone}`} style={{fontSize:11,fontWeight:700,color:"var(--blue)",textDecoration:"none"}}>📞 Call</a>
                <a href={bookingWaLink(`Hi ${(sourceBooking.customer_name||"").split(" ")[0]||"there"}, regarding your ${sourceBooking.vehicle_reg||job.vehicle_reg||""} booking${sourceBooking.preferred_date?` for ${sourceBooking.preferred_date}`:""} — `)}
                  target="_blank" rel="noreferrer" style={{fontSize:11,fontWeight:700,color:"#25D366",textDecoration:"none"}}>📱 WA</a>
              </>}
            </div>
          )}
        </div>
        {/* ── CANCELLED stamp overlay — same spot/style as PAID; wins over payment stamps ── */}
        {job.is_cancelled&&(
          <div style={{position:"absolute",top:16,right:16,transform:"rotate(-10deg)",
            border:"3px solid #ef4444",borderRadius:7,padding:"7px 16px",
            color:"#ef4444",fontWeight:900,fontSize:20,letterSpacing:".18em",
            opacity:.8,fontFamily:"DM Mono,monospace",textTransform:"uppercase",
            lineHeight:1,background:"rgba(239,68,68,.05)",pointerEvents:"none",userSelect:"none"}}>
            Cancelled
          </div>
        )}
        {/* ── PAID stamp overlay ── */}
        {!job.is_cancelled&&invoice?.status==="paid"&&(
          <div style={{position:"absolute",top:16,right:16,transform:"rotate(-10deg)",
            border:"3px solid #dc2626",borderRadius:7,padding:"7px 16px",
            color:"#dc2626",fontWeight:900,fontSize:20,letterSpacing:".18em",
            opacity:.75,fontFamily:"DM Mono,monospace",textTransform:"uppercase",
            lineHeight:1,background:"rgba(220,38,38,.05)",pointerEvents:"none",userSelect:"none"}}>
            PAID
          </div>
        )}
        {!job.is_cancelled&&invoice?.status==="partial"&&(
          <div style={{position:"absolute",top:16,right:16,transform:"rotate(-10deg)",
            border:"3px solid #ff7a2e",borderRadius:7,padding:"7px 16px",
            color:"#ff7a2e",fontWeight:900,fontSize:20,letterSpacing:".18em",
            opacity:.75,fontFamily:"DM Mono,monospace",textTransform:"uppercase",
            lineHeight:1,background:"rgba(255,122,46,.05)",pointerEvents:"none",userSelect:"none"}}>
            PARTIAL
          </div>
        )}
      </div>

      {/* ── Back button / info strip ── */}
      <div style={{display:"flex",alignItems:"center",gap:8,padding:"7px 12px",background:"var(--surface)",border:"1px solid var(--border)",borderTop:"none",borderRadius:"0 0 10px 10px",marginBottom:12,flexWrap:"wrap"}}>
        <button onClick={onBack} style={{display:"flex",alignItems:"center",gap:6,padding:"7px 14px",background:"linear-gradient(135deg,#334155,#475569)",color:"#fff",border:"none",borderRadius:10,cursor:"pointer",fontSize:13,fontWeight:800,boxShadow:"0 2px 8px rgba(0,0,0,.25)",letterSpacing:".01em"}}>← {t.wsBack||"Back"}</button>
        {onRefresh&&(
          <button className="btn btn-ghost btn-sm" disabled={refreshing}
            onClick={async()=>{ setRefreshing(true); try{await onRefresh();}finally{setRefreshing(false);} }}
            style={{padding:"6px 10px",minWidth:32}} title="Refresh">
            <span style={{display:"inline-block",animation:refreshing?"spin 0.8s linear infinite":"none",fontSize:15,lineHeight:1}}>🔄</span>
          </button>
        )}
        {job.customer_phone&&(()=>{
          const ph=(job.customer_phone||"").replace(/\D/g,"");
          return(
            <div style={{display:"flex",gap:4,flexShrink:0}}>
              <a href={`tel:${ph}`}
                style={{display:"flex",alignItems:"center",gap:3,padding:"4px 8px",background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.35)",borderRadius:7,textDecoration:"none",color:"var(--blue)",fontSize:11,fontWeight:700}}>
                📞
              </a>
              <a href={waLink(ph,`Hi ${(job.customer_name||"").split(" ")[0]||"there"}, regarding your ${job.vehicle_reg||"vehicle"} — `)}
                target="_blank" rel="noreferrer"
                style={{display:"flex",alignItems:"center",gap:3,padding:"4px 8px",background:"rgba(37,211,102,.12)",border:"1px solid rgba(37,211,102,.35)",borderRadius:7,textDecoration:"none",color:"#25d366",fontSize:11,fontWeight:700}}>
                💬
              </a>
              <button
                onClick={()=>{ navigator.clipboard.writeText(job.customer_name||"").then(()=>{ window.location.href="weixin://"; }).catch(()=>{ window.location.href="weixin://"; }); }}
                style={{display:"flex",alignItems:"center",gap:3,padding:"4px 8px",background:"rgba(9,187,7,.12)",border:"1px solid rgba(9,187,7,.35)",borderRadius:7,cursor:"pointer",color:"#09bb07",fontSize:11,fontWeight:700}}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 10.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm7 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM12 2C6.477 2 2 6.253 2 11.5c0 2.304.87 4.411 2.304 6.03L3 22l4.682-1.558A10.46 10.46 0 0 0 12 21c5.523 0 10-4.253 10-9.5S17.523 2 12 2z"/></svg>
              </button>
              <button title="Draft a message to the customer" onClick={()=>setMsgOpen(true)}
                style={{display:"flex",alignItems:"center",gap:3,padding:"4px 8px",background:"rgba(255,122,46,.12)",border:"1px solid rgba(255,122,46,.4)",borderRadius:7,cursor:"pointer",color:"var(--accent)",fontSize:11,fontWeight:700}}>✉</button>
              {msgOpen&&<WsCustomerMessageModal wsProfile={wsProfile} onClose={()=>setMsgOpen(false)}
                ctx={{name:job.customer_name,phone:job.customer_phone,reg:job.vehicle_reg,make:job.vehicle_make,model:resolveCarModel(vehicles,job.vehicle_make,job.vehicle_model),year:job.vehicle_year||"",date:"",
                  defaultTpl:job.status==="Ordered"?"parts":"ready"}}/>}
            </div>
          );
        })()}
        {onGoToScrapMatch&&(job.vin||job.vehicle_make)&&(
          <button onClick={()=>onGoToScrapMatch(job.id)} title="Find a matching scrapyard vehicle for this car"
            style={{flexShrink:0,display:"flex",alignItems:"center",gap:4,padding:"4px 9px",
              background:"rgba(20,184,166,.12)",border:"1px solid rgba(20,184,166,.45)",
              borderRadius:8,cursor:"pointer",color:"#14b8a6",fontSize:11,fontWeight:700}}>
            🔎 Scrapyard
          </button>
        )}
        {job.vin&&(
          <button onClick={()=>setVinPopup(true)}
            style={{flexShrink:0,display:"flex",alignItems:"center",gap:4,padding:"4px 9px",
              background:"rgba(99,102,241,.12)",border:"1px solid rgba(99,102,241,.4)",
              borderRadius:8,cursor:"pointer",color:"#6366f1",fontSize:11,fontWeight:700,
              fontFamily:"DM Mono,monospace",letterSpacing:".04em"}}>
            🔍 VIN
          </button>
        )}
        {wsRole==="main"&&onMoveJob&&wsProfile?.move_pin&&(
          <button onClick={()=>{setMovePinVal("");setMovePinErr("");setMovePinOpen(true);}}
            style={{flexShrink:0,display:"flex",alignItems:"center",gap:4,padding:"4px 9px",
              background:"rgba(251,191,36,.12)",border:"1px solid rgba(251,191,36,.4)",
              borderRadius:8,cursor:"pointer",color:"var(--yellow)",fontSize:11,fontWeight:700}}>
            🔀 {t.wsMove}
          </button>
        )}
        {onSaveWsBooking&&(
          <button onClick={()=>setNewBooking({complaint:"",preferred_date:""})}
            style={{flexShrink:0,display:"flex",alignItems:"center",gap:4,padding:"4px 9px",
              background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.4)",
              borderRadius:8,cursor:"pointer",color:"var(--blue)",fontSize:11,fontWeight:700}}>
            🗓️ New Booking
          </button>
        )}
        {replies.length>0&&(
          <button onClick={()=>{setShowReplies(true);loadReplies();}} title="Names and prices sent back from the job card link"
            style={{flexShrink:0,display:"flex",alignItems:"center",gap:4,padding:"4px 9px",
              background:"rgba(255,122,46,.12)",border:"1px solid rgba(255,122,46,.45)",
              borderRadius:8,cursor:"pointer",color:"var(--accent)",fontSize:11,fontWeight:700}}>
            💬 Replies <span style={{background:"var(--accent)",color:"#fff",borderRadius:99,padding:"0 6px",fontSize:10}}>{replies.length}</span>
          </button>
        )}
        <div style={{flex:1}}/>
      </div>
      {/* ── Inspect shortcut — deliberately alarming while incomplete. This used to sit
          here looking like any other neutral button, which is exactly why inspections
          kept getting skipped: nothing about it said "you haven't done this yet". ── */}
      {(()=>{
        const done = checklistLoaded ? CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")!=="pending").length : 0;
        const total = CHECKLIST_ITEMS.length;
        const allDone = checklistLoaded && done===total && total>0;
        const notStarted = checklistLoaded && done===0;
        const pending = checklistLoaded && !allDone;
        const active = inspectPopup;
        return (
          <button onClick={()=>setInspectPopup(true)} style={{
            display:"flex",alignItems:"center",justifyContent:"space-between",
            width:"100%",marginBottom:8,padding:"10px 16px",
            background:active?"#16a34a":allDone?"rgba(22,163,74,.12)":pending?"rgba(248,113,113,.12)":"var(--surface2)",
            border:`1.5px solid ${active?"#16a34a":allDone?"#16a34a":pending?"var(--red)":"var(--border)"}`,
            borderRadius:10,cursor:"pointer",boxSizing:"border-box",
            boxShadow:active?"0 2px 10px rgba(22,163,74,.3)":"none",
            animation:notStarted&&!active?"pulseWarn 1.6s ease-in-out infinite":undefined,
          }}>
            <span style={{display:"flex",alignItems:"center",gap:8}}>
              <span style={{fontSize:18}}>{pending&&!active?"📋":"✅"}</span>
              <span style={{fontSize:14,fontWeight:800,color:active?"#fff":pending?"var(--red)":allDone?"#16a34a":"var(--text2)",letterSpacing:".01em"}}>
                {pending&&!active?"Inspection not done":(t.wsTabInspect||"Inspection")}
              </span>
            </span>
            <span style={{display:"flex",alignItems:"center",gap:6}}>
              {checklistLoaded&&(
                <span style={{fontSize:11,fontWeight:700,
                  color:active?"rgba(255,255,255,.9)":pending?"var(--red)":allDone?"#16a34a":"var(--text3)",
                  background:active?"rgba(255,255,255,.2)":pending?"rgba(248,113,113,.15)":allDone?"rgba(22,163,74,.15)":"var(--surface3)",
                  borderRadius:99,padding:"2px 8px"}}>
                  {done}/{total}
                </span>
              )}
              {allDone&&!active&&<span style={{fontSize:18}}>✅</span>}
              <span style={{fontSize:14,color:active?"rgba(255,255,255,.7)":pending?"var(--red)":"var(--text3)"}}>›</span>
            </span>
          </button>
        );
      })()}

      {/* ── Status pipeline bar ── */}
      {(()=>{
        const isPaid = invoice?.status==="paid";
        const isInvoiced = !!invoice;
        const isProblem = !!job.is_problem;
        const isCancelled = !!job.is_cancelled;
        const STAGES = [
          {key:"Pending",         label:"⏳ "+(t.wsStPending||"Pending"),          color:"#a78bfa", bg:"rgba(167,139,250,.18)", mechanic:true},
          {key:"Checkup",         label:"🔎 "+(t.checkup||"Checkup"),              color:"#38bdf8", bg:"rgba(56,189,248,.18)",  mechanic:true},
          {key:"In Progress",     label:"⚙️ "+(t.inProgress||"In Progress"),       color:"#fbbf24", bg:"rgba(251,191,36,.18)",  mechanic:true},
          {key:"Quoting",         label:"💬 "+(t.quoting||"Quoting"),              color:"#a78bfa", bg:"rgba(167,139,250,.18)", mechanic:false},
          {key:"Ordered",         label:"📦 "+(t.ordered||"Ordered"),              color:"#818cf8", bg:"rgba(129,140,248,.18)", mechanic:false},
          {key:"Done",            label:"✅ "+(t.done||"Done"),                    color:"#34d399", bg:"rgba(52,211,153,.18)",  mechanic:false},
          {key:"Invoiced",        label:"🧾 "+(t.wsStInvoiced||"Invoiced"),         color:"#ff7a2e", bg:"rgba(255,122,46,.18)",  mechanic:false, derived:true},
          {key:"Payment Received",label:"💚 "+(t.wsStPaid||"Paid"),                color:"#10b981", bg:"rgba(16,185,129,.18)",  mechanic:false, derived:true},
        ];
        const activeKey = isPaid?"Payment Received":isInvoiced?"Invoiced":job.status;
        const visibleStages = wsRole==="mechanic" ? STAGES.filter(s=>s.mechanic) : STAGES;
        const phone=job.customer_phone||"";
        const showWa=(job.status==="Done"||job.status==="Delivered")&&phone;
        return (
          <div style={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:10,padding:"8px 12px",marginBottom:8}}>
            <div style={{display:"flex",alignItems:"flex-start",gap:0}}>
              <div style={{flex:1,display:"flex",alignItems:"flex-start",overflowX:"auto",scrollbarWidth:"none",gap:0}}>
              {visibleStages.map((s,i)=>{
                const active = activeKey===s.key;
                const stageIdx = visibleStages.findIndex(st=>st.key===activeKey);
                const done = i < stageIdx;
                const clickable = !s.derived;
                const short = s.key==="Payment Received"?(t.wsStPaid||"Paid"):s.key==="In Progress"?(t.wsStInProg||"In Prog."):tSt(s.key);
                return (
                  <span key={s.key} style={{display:"contents"}}>
                    {i>0&&<div style={{flex:1,height:2,minWidth:6,maxWidth:28,marginTop:11,background:done?visibleStages[i-1].color:"var(--border)",transition:"background .3s",flexShrink:1,alignSelf:"flex-start"}}/>}
                    <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3,flexShrink:0}}>
                      <button
                        disabled={!clickable}
                        onClick={clickable?()=>onSaveJob({...job,status:s.key}):undefined}
                        title={s.key}
                        style={{
                          width:24,height:24,borderRadius:"50%",padding:0,
                          border:`2px solid ${active||done?s.color:"var(--border2)"}`,
                          background:done?s.color:active?s.color:"var(--surface2)",
                          color:done||active?"#fff":"var(--text3)",
                          cursor:clickable?"pointer":"default",
                          display:"flex",alignItems:"center",justifyContent:"center",
                          fontSize:done?11:10,fontWeight:700,
                          boxShadow:active?`0 0 10px ${s.color}70`:"none",
                          transition:"all .2s",fontFamily:"DM Sans,sans-serif",flexShrink:0,
                        }}>
                        {done?"✓":i+1}
                      </button>
                      <span style={{fontSize:9,fontWeight:active?700:500,color:active?s.color:done?"var(--text2)":"var(--text3)",textAlign:"center",whiteSpace:"nowrap",maxWidth:46,overflow:"hidden",textOverflow:"ellipsis",lineHeight:1.1}}>
                        {short}
                      </span>
                    </div>
                  </span>
                );
              })}
              </div>
              {/* Problem Job + Car Ready — inline right of stepper */}
              <div style={{display:"flex",flexDirection:"column",gap:4,flexShrink:0,marginLeft:6,alignSelf:"center"}}>
                {wsRole!=="mechanic"&&(
                  <button
                    onClick={()=>onSaveJob({...job,is_problem:!isProblem,problem_prev_status:!isProblem?job.status:job.problem_prev_status})}
                    title={t.wsProblemJob||"Problem Job"}
                    style={{background:"none",border:"none",cursor:"pointer",padding:"2px",flexShrink:0,display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
                    <svg width="30" height="26" viewBox="0 0 30 26">
                      <polygon points="15,2 1,24 29,24"
                        fill={isProblem?"#ef4444":"transparent"}
                        stroke={isProblem?"#ef4444":"var(--border2)"}
                        strokeWidth="2" strokeLinejoin="round"/>
                      <text x="15" y="20" textAnchor="middle" fontSize="11" fontWeight="bold"
                        fill={isProblem?"#fff":"var(--text3)"}>!</text>
                    </svg>
                  </button>
                )}
                {wsRole!=="mechanic"&&(
                  <button
                    onClick={()=>{
                      if(isCancelled) return onSaveJob({...job,is_cancelled:false,status:job.cancelled_prev_status||"Pending"});
                      if(window.confirm(`Cancel job ${job.id} for ${job.customer_name}? Customer didn't proceed.`)) onSaveJob({...job,is_cancelled:true,cancelled_prev_status:job.status});
                    }}
                    title={isCancelled?"Reopen — return to previous stage":"Cancel job — customer didn't proceed"}
                    style={{background:"none",border:"none",cursor:"pointer",padding:"2px",flexShrink:0,display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
                    <svg width="30" height="26" viewBox="0 0 30 26">
                      <circle cx="15" cy="13" r="12"
                        fill={isCancelled?"#ef4444":"transparent"}
                        stroke={isCancelled?"#ef4444":"var(--border2)"}
                        strokeWidth="2"/>
                      <text x="15" y="18" textAnchor="middle" fontSize="14" fontWeight="bold"
                        fill={isCancelled?"#fff":"var(--text3)"}>✕</text>
                    </svg>
                  </button>
                )}
                {showWa&&(()=>{
                  const name=job.customer_name||"there";
                  const reg=job.vehicle_reg?`your ${job.vehicle_make?`${job.vehicle_make} `:""}${resolvedVehicleModel?`${resolvedVehicleModel} `:""}(${job.vehicle_reg})`:"your vehicle";
                  const shopName=wsProfile?.name||settings?.shop_name||"Workshop";
                  const shopPhone=wsProfile?.phone||settings?.phone||"";
                  const msg=`Hi ${name}! 🎉 Great news — ${reg} is ready for collection at *${shopName}*.\n\nPlease contact us to arrange collection${shopPhone?` on ${shopPhone}`:""}.`;
                  return (
                    <a href={waLink(phone,msg)} target="_blank" rel="noreferrer"
                      style={{display:"flex",alignItems:"center",gap:3,padding:"3px 8px",border:"1px solid rgba(37,211,102,.35)",borderRadius:12,textDecoration:"none",color:"#25D366",fontSize:10,fontWeight:700,whiteSpace:"nowrap"}}>
                      📱 Ready
                    </a>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ══ Job context card — compact unified design ══ */}
      <div style={{marginBottom:10,borderRadius:10,overflow:"hidden",border:"1px solid var(--border)",background:"var(--surface)"}}>
        {(job.complaint||complaintEdit)&&(
          <div style={{borderBottom:"1px solid var(--border)",borderLeft:"3px solid #ef4444"}}>
            {complaintEdit?(
              <div style={{padding:"10px 14px"}}>
                <textarea value={complaintVal} onChange={e=>setComplaintVal(e.target.value)}
                  placeholder="Customer complaint..."
                  style={{width:"100%",fontSize:14,padding:"7px 9px",borderRadius:7,border:"1px solid rgba(239,68,68,.5)",background:"var(--surface)",color:"var(--text)",resize:"vertical",minHeight:60,fontFamily:"DM Sans,sans-serif",outline:"none",boxSizing:"border-box"}}
                  autoFocus/>
                <div style={{display:"flex",gap:8,marginTop:6}}>
                  <button className="btn btn-sm" style={{flex:1,background:"#ef4444",color:"#fff",border:"none"}} disabled={savingComplaint}
                    onClick={async()=>{setSavingComplaint(true);await onSaveJob({...job,complaint:complaintVal.trim()||null});setSavingComplaint(false);setComplaintEdit(false);}}>
                    {savingComplaint?"Saving...":"💾 Save"}
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={()=>{setComplaintVal(job.complaint||"");setComplaintEdit(false);}}>Cancel</button>
                </div>
              </div>
            ):(
              <div style={{display:"flex",alignItems:"flex-start",gap:10,padding:"10px 14px"}}>
                <span style={{fontSize:13,fontWeight:700,color:"#ef4444",whiteSpace:"nowrap",minWidth:86,paddingTop:1}}>⚠️ Complaint</span>
                <span style={{fontSize:15,fontWeight:600,color:"var(--text)",lineHeight:1.4,flex:1}}>{job.complaint}</span>
                <button onClick={()=>setComplaintEdit(true)}
                  style={{fontSize:12,padding:"3px 10px",background:"rgba(239,68,68,.12)",border:"1px solid rgba(239,68,68,.3)",borderRadius:6,cursor:"pointer",color:"#ef4444",fontWeight:700,flexShrink:0}}>
                  Edit
                </button>
              </div>
            )}
          </div>
        )}
        {latestRenewal&&(
          <div style={{borderBottom:"1px solid var(--border)",borderLeft:"3px solid #22d3ee"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",flexWrap:"wrap"}}>
              <span style={{fontSize:13,fontWeight:700,color:"#22d3ee",whiteSpace:"nowrap",minWidth:86}}>🪪 Renewal</span>
              <div style={{flex:1,fontSize:13,color:"var(--text2)",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                {renewalStatusBadge(latestRenewal)}
                {renewalSentLabel(latestRenewal)&&<span>{renewalSentLabel(latestRenewal)}</span>}
                {(latestRenewal.receipt_url||latestRenewal.new_licence_url)&&<span style={{color:"var(--green)",fontWeight:700}}>✅ Docs ready</span>}
              </div>
              <button onClick={()=>setRenewalDocsModal(true)}
                style={{fontSize:12,padding:"3px 10px",border:"none",borderRadius:6,cursor:"pointer",fontWeight:700,flexShrink:0,
                  background:(latestRenewal.receipt_url||latestRenewal.new_licence_url)?"rgba(52,211,153,.15)":"rgba(34,211,238,.12)",
                  color:(latestRenewal.receipt_url||latestRenewal.new_licence_url)?"var(--green)":"#22d3ee"}}>
                📎 Docs
              </button>
            </div>
            {/* New disc's expiry was read straight off its barcode when the
                agent uploaded it — offer to carry it onto the vehicle record
                so next year's renewal (and the Car Details card) starts from
                the real new date instead of the current job's stale one. */}
            {latestRenewal.new_licence_expiry && latestRenewal.new_licence_expiry!==(vehicleRecord?.licence_disc_expiry||job?.licence_disc_expiry) && (
              <div style={{display:"flex",alignItems:"center",gap:10,padding:"8px 14px",background:"rgba(52,211,153,.08)",flexWrap:"wrap"}}>
                <span style={{fontSize:12,color:"var(--text2)"}}>🆕 New disc expires <strong style={{color:"var(--green)"}}>{latestRenewal.new_licence_expiry}</strong></span>
                {vehicleRecord&&onPatchWsVehicle&&(
                  <button disabled={applyingExpiry} onClick={async()=>{
                    setApplyingExpiry(true);
                    try{
                      await api.patch("workshop_vehicles","id",vehicleRecord.id,{licence_disc_expiry:latestRenewal.new_licence_expiry});
                      onPatchWsVehicle(vehicleRecord.id,{licence_disc_expiry:latestRenewal.new_licence_expiry});
                    } finally { setApplyingExpiry(false); }
                  }} style={{fontSize:11,padding:"3px 10px",border:"none",borderRadius:6,cursor:"pointer",fontWeight:700,background:"var(--green)",color:"#fff"}}>
                    {applyingExpiry?"⏳ Updating…":"✅ Update Vehicle Record"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {job.diagnosis&&(
          <div style={{display:"flex",alignItems:"flex-start",gap:10,padding:"10px 14px",borderBottom:"1px solid var(--border)",borderLeft:"3px solid #3b82f6"}}>
            <span style={{fontSize:13,fontWeight:700,color:"#3b82f6",whiteSpace:"nowrap",minWidth:86,paddingTop:1}}>🔍 Diagnosis</span>
            <span style={{fontSize:15,color:"var(--text)",lineHeight:1.4}}>{job.diagnosis}</span>
          </div>
        )}
        {job.return_reason&&(
          <div style={{display:"flex",alignItems:"flex-start",gap:10,padding:"10px 14px",borderBottom:"1px solid var(--border)",borderLeft:"3px solid #f59e0b"}}>
            <span style={{fontSize:13,fontWeight:700,color:"#f59e0b",whiteSpace:"nowrap",minWidth:86,paddingTop:1}}>🔄 Return</span>
            <div>
              <div style={{fontSize:15,color:"var(--text)",lineHeight:1.4}}>{job.return_reason}</div>
              {job.parent_job_id&&<div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>Original: <code style={{fontFamily:"DM Mono,monospace"}}>{job.parent_job_id}</code></div>}
            </div>
          </div>
        )}
        {/* Note row */}
        <div style={{borderLeft:"3px solid #d97706"}}>
          {noteEdit?(
            <div style={{padding:"10px 14px"}}>
              <textarea value={noteVal} onChange={e=>setNoteVal(e.target.value)}
                placeholder="Add a remark or internal note..."
                style={{width:"100%",fontSize:14,padding:"7px 9px",borderRadius:7,border:"1px solid rgba(251,191,36,.5)",background:"var(--surface)",color:"var(--text)",resize:"vertical",minHeight:60,fontFamily:"DM Sans,sans-serif",outline:"none",boxSizing:"border-box"}}
                autoFocus/>
              <div style={{display:"flex",gap:8,marginTop:6}}>
                <button className="btn btn-sm" style={{flex:1,background:"#d97706",color:"#fff",border:"none"}} disabled={savingNote}
                  onClick={async()=>{setSavingNote(true);await onSaveJob({...job,notes:noteVal.trim()||null});setSavingNote(false);setNoteEdit(false);}}>
                  {savingNote?"Saving...":"💾 Save"}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={()=>{setNoteVal(job.notes||"");setNoteEdit(false);}}>Cancel</button>
              </div>
            </div>
          ):(
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",cursor:"pointer"}} onClick={()=>setNoteEdit(true)}>
              <span style={{fontSize:13,fontWeight:700,color:"#d97706",whiteSpace:"nowrap",minWidth:86}}>📝 Note</span>
              <span style={{fontSize:15,flex:1,color:noteVal?"var(--text)":"var(--text3)",fontStyle:noteVal?"normal":"italic",lineHeight:1.4}}>{noteVal||"Add a remark…"}</span>
              <button onClick={e=>{e.stopPropagation();setNoteEdit(true);}}
                style={{fontSize:12,padding:"3px 10px",background:"rgba(217,119,6,.12)",border:"1px solid rgba(217,119,6,.3)",borderRadius:6,cursor:"pointer",color:"#d97706",fontWeight:700,flexShrink:0}}>
                {noteVal?"Edit":"+ Add"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── VIN popup ── */}
      {vinPopup&&job.vin&&(
        <Overlay onClose={()=>setVinPopup(false)}>
          <MHead title="VIN" onClose={()=>setVinPopup(false)}/>
          {/* VIN value + copy */}
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14,padding:"10px 14px",background:"var(--surface2)",borderRadius:10,border:"1px solid var(--border)"}}>
            <code style={{fontFamily:"DM Mono,monospace",fontSize:15,fontWeight:800,letterSpacing:"1.5px",color:"#6366f1",flex:1,wordBreak:"break-all"}}>{job.vin}</code>
            <button onClick={()=>navigator.clipboard.writeText(job.vin).then(()=>alert("VIN copied!"))}
              style={{flexShrink:0,fontSize:11,padding:"5px 11px",background:"var(--surface)",border:"1px solid var(--border)",borderRadius:7,cursor:"pointer",color:"var(--text3)",fontWeight:600}}>📋 Copy</button>
          </div>
          {/* Decoded fields */}
          {(()=>{
            const d=decodeVin(job.vin);
            if(!d) return null;
            const fields=[
              {k:"Year",   v:d.year},
              {k:"Origin", v:d.country},
              {k:"Make",   v:d.make},
              d.model?{k:"Model", v:d.model}:null,
              d.plant?{k:"Plant", v:d.plant}:null,
            ].filter(Boolean);
            return (
              <div style={{marginBottom:14,padding:"10px 12px",background:"rgba(99,102,241,.07)",borderRadius:10,border:"1px solid rgba(99,102,241,.2)"}}>
                <div style={{fontSize:10,fontWeight:800,color:"#6366f1",textTransform:"uppercase",letterSpacing:".08em",marginBottom:8}}>📡 Decoded</div>
                <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                  {fields.map(f=>(
                    <div key={f.k} style={{fontSize:12,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:6,padding:"3px 10px",lineHeight:1.5}}>
                      <span style={{color:"var(--text3)",marginRight:4,fontSize:10}}>{f.k}:</span>
                      <span style={{fontWeight:700,color:"var(--text)"}}>{f.v}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
          {/* Tool links */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8}}>
            {vinSearchLinks.map(lk=>(
              <a key={lk.label} href={lk.href} target="_blank" rel="noopener noreferrer"
                onClick={lk.copyVin?()=>navigator.clipboard.writeText(job.vin):undefined}
                style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"12px 4px",
                  background:lk.bg,border:`1px solid ${lk.color}44`,borderRadius:10,
                  color:lk.color,textDecoration:"none",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
                <span style={{fontSize:22}}>{lk.icon}</span>
                <span>{lk.label}</span>
              </a>
            ))}
            <button onClick={()=>{navigator.clipboard.writeText(job.vin);window.open(`https://www.autozoneonline.co.za/t/index?q=${encodeURIComponent(job.vin)}`,"_blank");}}
              style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"12px 4px",
                background:"rgba(220,38,38,.1)",border:"1px solid rgba(220,38,38,.3)",borderRadius:10,
                color:"#dc2626",cursor:"pointer",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
              <span style={{fontSize:22}}>🔴</span><span>AutoZone</span>
            </button>
            <button onClick={()=>window.open(`https://www.amayama.com/search/?q=${encodeURIComponent(job.vin)}`,"_blank")}
              style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"12px 4px",
                background:"rgba(14,165,233,.1)",border:"1px solid rgba(14,165,233,.3)",borderRadius:10,
                color:"#0ea5e9",cursor:"pointer",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
              <span style={{fontSize:22}}>🔧</span><span>Amayama</span>
            </button>
            <button onClick={()=>{navigator.clipboard.writeText(job.vin);alert("VIN copied!\n\nPaste it into WolfOil's VIN field.");window.open("https://za.wolfoil.com/en-us/oil-finder","_blank");}}
              style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"12px 4px",
                background:"rgba(255,122,46,.1)",border:"1px solid rgba(255,122,46,.3)",borderRadius:10,
                color:"#ff7a2e",cursor:"pointer",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
              <span style={{fontSize:22}}>🛢️</span><span>WolfOil</span>
            </button>
          </div>
          {/* 7zap bookmarklet — one-time drag, then auto-fills+searches the VIN on 7zap's tab */}
          <div style={{marginTop:10,padding:"8px 10px",background:"var(--surface2)",border:"1px dashed var(--border2)",borderRadius:8,fontSize:11,color:"var(--text3)",lineHeight:1.5}}>
            🔖 <a href={SEVENZAP_BOOKMARKLET} draggable="true"
              onClick={e=>{e.preventDefault();alert("Drag this link up to your bookmarks bar (don't click it).\n\nThen: open 7zap, and once — click your new bookmark. It'll auto-paste the copied VIN and run the search.");}}
              style={{color:"var(--blue)",fontWeight:700,textDecoration:"none",padding:"2px 6px",background:"rgba(96,165,250,.12)",borderRadius:5,border:"1px solid rgba(96,165,250,.3)"}}>
              7zap Auto-fill
            </a> — drag to your bookmarks bar once, then click it on the 7zap tab to skip the manual paste.
          </div>
          {isChineseVin(job.vin)&&(
            <div style={{marginTop:8,padding:"8px 10px",background:"var(--surface2)",border:"1px dashed var(--border2)",borderRadius:8,fontSize:11,color:"var(--text3)",lineHeight:1.5}}>
              🔖 <a href={CCM_BOOKMARKLET} draggable="true"
                onClick={e=>{e.preventDefault();alert("Drag this link up to your bookmarks bar (don't click it).\n\nThen: click the 🇨🇳 ChinaCarMart button (it copies the VIN), and on the ChinaCarMart tab click your new bookmark. After 2 seconds it pastes the VIN and presses Decode VIN.");}}
                style={{color:"#dc2626",fontWeight:700,textDecoration:"none",padding:"2px 6px",background:"rgba(220,38,38,.12)",borderRadius:5,border:"1px solid rgba(220,38,38,.3)"}}>
                ChinaCarMart Auto-fill
              </a> — drag to your bookmarks bar once, then click it on the ChinaCarMart tab: waits 2s, pastes the VIN and decodes.
            </div>
          )}
        </Overlay>
      )}

      {/* ── Tab nav: hub menu or back-button + sub-tabs ── */}
      {(()=>{
        const payBadge = invoice?.status==="paid"?"✓":invoice?.status==="partial"?"½":null;
        const ALL_FLAT_TABS = [
          {id:"car",     icon:"🚗", label:t.wsTabCar||"Car"},
          {id:"inspect", icon:"✅", label:t.wsTabInspect||"Inspect", badge:checklistLoaded?`${CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")!=="pending").length}/${CHECKLIST_ITEMS.length}`:null},
          {id:"photos",  icon:"📷", label:t.wsTabPhotos||"Photos",  badge:savedPhotos.length>0?savedPhotos.length:null},
          {id:"docs",    icon:"📎", label:t.wsTabDocs||"Docs",      badge:jobDocs.length>0?jobDocs.length:null},
          ...(wsRole!=="mechanic"?[
            {id:"quote",   icon:"📝", label:t.wsTabQuote||"Quote",   badge:quote?{accepted:"✓",converted:"↗",declined:"✗"}[quote.status]||null:null},
            {id:"invoice", icon:"🧾", label:t.invoice||"Invoice",    badge:invoice?{paid:"✓",partial:"½"}[invoice.status]||null:null},
            {id:"payment", icon:"💳", label:t.wsTabPayment||"Payment", badge:payBadge},
          ]:[]),
        ];
        const CHAPTERS = [
          {id:"ch_car",  icon:"car", label:t.wsChCar||"Car",        color:"#2563eb", tabs:["car"],          onClick:()=>setCarPopup(true)},
          {id:"ch_docs", icon:"camera", label:t.wsChDocs||"Photo & Doc", color:"#7c3aed", tabs:["photos","docs"],onClick:()=>{setDocsPopup(true);setDocsPopupTab("photos");}},
          // Send this job card (details, photos, inspection, price form) to a mechanic or painter by WhatsApp
          {id:"ch_send", icon:"send", label:"Send Job Card", color:"#16a34a", tabs:[], badge:wsRole!=="mechanic"?(replies.length>0?`${replies.length} ${replies.length===1?"reply":"replies"}`:sends.length>0?`Sent to ${new Set(sends.map(x=>(x.name||"").trim().toLowerCase())).size}`:null):null, onClick:openSendMech},
          ...(wsRole!=="mechanic"?[
            {id:"ch_partsq",icon:"clipboard", label:"Parts Quotation",         color:"#0f766e", tabs:[],              onClick:()=>{ setQuotePopupQuoteOnly(true);  setQuotePopup(true); setQuotePopupTab("quote"); }},
            {id:"ch_bill",icon:"file", label:t.wsChBill||"Quote & Invoice",  color:"#ea580c", tabs:["quote","invoice"],onClick:()=>{ setQuotePopupQuoteOnly(false); setQuotePopup(true); setQuotePopupTab(invoice?"invoice":"quote"); }},
            {id:"ch_pay", icon:"card", label:t.wsChPay||"Payment",     color:"#059669", tabs:["payment"],      onClick:()=>setPayPopup(true)},
          ]:[
            // Mechanics can't open "Parts Quotation" (it's inside the money-gated
            // Quote/Invoice popup, which also shows priced job items) — but they still
            // need a way to send a parts list to a supplier, so give them a direct tile
            // straight to SupplierSendModal, which is itself already mechanic-safe
            // (its price-showing "Send History" half is fed empty data for this role).
            {id:"ch_supplier",icon:"send", label:"Send to Supplier", color:"#16a34a", tabs:[], onClick:()=>setSupplierModal(true)},
          ]),
        ];

        // ── Hub menu state: show tiles only ──
        if(jobTab==="menu"){
          const tileSize = isMobile ? {iconSize:28,labelSize:9,padding:"14px 4px",gap:4,borderRadius:12} : {iconSize:36,labelSize:12,padding:"20px 10px",gap:6,borderRadius:14};
          const row1 = CHAPTERS.filter(ch=>["ch_car","ch_docs","ch_send"].includes(ch.id));
          const row2 = CHAPTERS.filter(ch=>!["ch_car","ch_docs","ch_send"].includes(ch.id));
          // Calm tiles: neutral surface with the chapter colour on the icon chip and
          // label only — five full-saturation blocks competed and nothing read primary.
          const renderTile = ch=>(
            <button key={ch.id} onClick={ch.onClick} style={{
              position:"relative",
              display:"flex",flexDirection:"column",alignItems:"center",gap:tileSize.gap,
              padding:tileSize.padding,border:`1.5px solid ${ch.color}38`,borderRadius:tileSize.borderRadius,cursor:"pointer",
              background:"var(--surface)",color:"var(--text)",
              boxShadow:"0 2px 10px rgba(0,0,0,.10)",
              transition:"transform .12s,box-shadow .12s,border-color .12s",
              WebkitTapHighlightColor:"transparent",flex:1,
            }}>
              <span style={{display:"inline-flex",background:`${ch.color}16`,borderRadius:12,padding:isMobile?"9px 16px":"11px 20px",color:ch.color}}><HubIcon name={ch.icon} size={Math.round(tileSize.iconSize*0.85)}/></span>
              <span style={{fontSize:tileSize.labelSize,fontWeight:700,lineHeight:1.2,textAlign:"center",letterSpacing:".01em",color:ch.color}}>{ch.label}</span>
              {ch.badge&&<span style={{position:"absolute",top:6,right:8,fontSize:10,fontWeight:800,background:"var(--accent)",color:"#fff",borderRadius:99,padding:"2px 8px"}}>{ch.badge}</span>}
            </button>
          );
          const hasSpareShop = !!wsProfile?.linked_branch_id && !!onGoToSpareShop;
          const _linkedV = job.vehicle_make&&job.vehicle_model
            ? vehicles.find(v=>(v.code===job.vehicle_model||v.model===job.vehicle_model)&&normMake(v.make)===normMake(job.vehicle_make))
            : null;
          const isCodeLinked = !!_linkedV;
          return (
            <div style={{display:"flex",flexDirection:"column",gap:isMobile?8:12,marginBottom:14}}>
              <div style={{display:"flex",gap:isMobile?8:12}}>
                {row1.map(renderTile)}
                {hasSpareShop&&isCodeLinked&&(
                  <button onClick={()=>onGoToSpareShop(job.vehicle_make||"",_linkedV.model||"",_linkedV.code||"",job.vin||"",job.engine_no||"",job.vehicle_reg||"",job.id,`${[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")}${job.vehicle_reg?` · ${job.vehicle_reg}`:""}`.trim()||job.id,job.customer_name||"")}
                    style={{
                      display:"flex",flexDirection:"column",alignItems:"center",gap:tileSize.gap,position:"relative",
                      padding:tileSize.padding,border:"1.5px solid #1d4ed838",borderRadius:tileSize.borderRadius,cursor:"pointer",
                      background:"var(--surface)",color:"var(--text)",boxShadow:"0 2px 10px rgba(0,0,0,.10)",
                      WebkitTapHighlightColor:"transparent",flex:1,minWidth:0,
                    }}>
                    <span style={{display:"inline-flex",background:"#1d4ed816",borderRadius:12,padding:isMobile?"9px 16px":"11px 20px",color:"#1d4ed8"}}><HubIcon name="store" size={Math.round(tileSize.iconSize*0.85)}/></span>
                    <span style={{fontSize:tileSize.labelSize,fontWeight:700,lineHeight:1.2,textAlign:"center",color:"#1d4ed8",maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{job.vehicle_make} · {_linkedV.model}</span>
                    <span style={{fontSize:tileSize.labelSize-1,color:"var(--text3)",lineHeight:1}}>{_linkedV.code}</span>
                    {spareShopPartsCount>0&&<span style={{position:"absolute",top:6,right:8,fontSize:10,fontWeight:800,background:"#1d4ed8",color:"#fff",borderRadius:99,padding:"2px 7px"}}>{spareShopPartsCount} parts</span>}
                  </button>
                )}
              </div>
              {row2.length>0&&<div style={{display:"flex",gap:isMobile?8:12}}>{row2.map(renderTile)}</div>}
              {onSubmitBuyoutOffer&&buyoutOffer!==undefined&&(
                buyoutOffer
                  ? <div style={{padding:"12px 14px",borderRadius:14,
                      background: buyoutOffer.status==="pending_confirmation" ? "rgba(251,191,36,.12)" : "rgba(52,211,153,.12)",
                      border: `1px solid ${buyoutOffer.status==="pending_confirmation" ? "rgba(251,191,36,.35)" : "rgba(52,211,153,.35)"}`}}>
                      {buyoutOffer.status==="pending_confirmation" ? (
                        wsRole!=="mechanic" ? (
                          <>
                            <div style={{fontWeight:700,fontSize:13,marginBottom:8}}>⏳ Buyout offer awaiting your confirmation — R{(+buyoutOffer.price||0).toLocaleString()}</div>
                            <button className="btn btn-primary btn-sm" disabled={buyoutConfirming} onClick={handleConfirmBuyout}>
                              {buyoutConfirming?"Confirming…":"✅ Confirm this price"}
                            </button>
                          </>
                        ) : (
                          <div style={{fontWeight:700,fontSize:13}}>⏳ Offer of R{(+buyoutOffer.price||0).toLocaleString()} sent to main/manager for confirmation — don't tell the customer yet.</div>
                        )
                      ) : (
                        <>
                          <div style={{fontWeight:700,fontSize:13}}>✅ You may offer R{(+buyoutOffer.price||0).toLocaleString()} to the customer — awaiting Car Sales review.</div>
                          {buyoutPriceEditor}
                        </>
                      )}
                    </div>
                  : <button onClick={()=>setBuyoutModal(true)}
                      style={{display:"flex",alignItems:"center",gap:12,width:"100%",padding:"14px 18px",borderRadius:14,border:"none",cursor:"pointer",
                        background:"linear-gradient(135deg,#065f46,#059669)",color:"#fff",
                        boxShadow:"0 4px 14px rgba(5,150,105,.35)",textAlign:"left",WebkitTapHighlightColor:"transparent"}}>
                      <span style={{fontSize:28,lineHeight:1}}>💰</span>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:13,fontWeight:800,letterSpacing:".02em",marginBottom:2}}>Sell This Car</div>
                        <div style={{fontSize:12,color:"rgba(255,255,255,.7)"}}>Offer to buy it from the customer instead of repairing</div>
                      </div>
                      <span style={{fontSize:20}}>›</span>
                    </button>
              )}
              {hasSpareShop&&!isCodeLinked&&(
                <div style={{position:"relative"}}><button onClick={()=>setMatchModelOpen(true)}
                      style={{display:"flex",alignItems:"center",gap:12,width:"100%",padding:"14px 18px",borderRadius:14,border:"1px dashed rgba(255,154,92,.6)",cursor:"pointer",
                        background:"rgba(255,154,92,.08)",color:"#ff7a2e",
                        textAlign:"left",WebkitTapHighlightColor:"transparent"}}>
                      <span style={{fontSize:24,lineHeight:1}}>🔗</span>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:13,fontWeight:800,letterSpacing:".02em",marginBottom:2}}>Link vehicle to browse spare parts</div>
                        <div style={{fontSize:12,color:"rgba(255,122,46,.7)"}}>
                          {job.vehicle_make&&job.vehicle_model?`${job.vehicle_make} ${resolvedVehicleModel} — tap to match vehicle code`:"Tap to match this car to a vehicle code"}
                        </div>
                      </div>
                      <span style={{fontSize:20}}>›</span>
                    </button>
                    <HelpIcon topic="match-vehicle" style={{position:"absolute",top:8,right:10}}/></div>
              )}
              <JobTimeProfitCard job={job} items={items} wsId={wsId||job.workshop_id} wsRole={wsRole} userName={userCtx?.name||""} wsLocked={wsLocked}/>
              {wsRole!=="mechanic"&&<JobReminderCard job={job} wsId={wsId||job.workshop_id} wsLocked={wsLocked}/>}
            </div>
          );
        }

        // ── Section open: back button + optional sub-tab row ──
        const activeChapter = CHAPTERS.find(ch=>ch.tabs.includes(jobTab));
        return (
          <div style={{marginBottom:10}}>
            <button onClick={()=>setJobTab("menu")} style={{
              display:"flex",alignItems:"center",gap:6,marginBottom:8,
              background:"linear-gradient(135deg,#334155,#475569)",color:"#fff",
              border:"none",borderRadius:10,cursor:"pointer",
              padding:isMobile?"7px 14px":"8px 16px",
              fontSize:isMobile?13:14,fontWeight:800,
              boxShadow:"0 2px 8px rgba(0,0,0,.25)",letterSpacing:".01em",
            }}>← {t.wsMenu||"Menu"}</button>
            {activeChapter&&activeChapter.tabs.length>1&&(
              <div style={{display:"flex",gap:isMobile?4:6,marginBottom:isMobile?6:10}}>
                {activeChapter.tabs.map(tabId=>{
                  const ti=ALL_FLAT_TABS.find(tt=>tt.id===tabId);
                  if(!ti) return null;
                  const isActive=jobTab===tabId;
                  return (
                    <button key={tabId} onClick={()=>setJobTab(tabId)} style={{
                      flex:1,padding:isMobile?"7px 4px":"9px 8px",border:"none",
                      borderRadius:isMobile?8:9,cursor:"pointer",
                      fontSize:isMobile?11:13,fontWeight:700,
                      background:isActive?"var(--accent)":"var(--surface3)",
                      color:isActive?"#fff":"var(--text2)",
                      display:"flex",alignItems:"center",justifyContent:"center",gap:isMobile?4:6,
                    }}>
                      <span>{ti.icon}</span><span>{ti.label}</span>
                      {ti.badge!=null&&<span style={{fontSize:isMobile?9:10,background:"rgba(255,255,255,.25)",borderRadius:99,padding:"1px 5px"}}>{ti.badge}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ══ CAR INFO popup ══ */}
      {carPopup&&(
        <Overlay onClose={()=>setCarPopup(false)}>
          <MHead title={"🚗 "+(job.make||"")+" "+(job.model||"")} onClose={()=>setCarPopup(false)}/>
          <div style={{padding:16}}>
          {/* Action buttons */}
          <div style={{position:"relative",display:"flex",gap:8,marginBottom:14,alignItems:"center"}}>
            {wsRole!=="mechanic"&&!wsLocked&&<button className="btn" onClick={()=>setEditJob(true)} style={{flex:1,background:"linear-gradient(135deg,#fbbf24 0%,#ff7a2e 55%,#ef4444 100%)",color:"#fff",padding:"13px 20px",fontSize:15,fontWeight:700,letterSpacing:"0.4px",borderRadius:12,boxShadow:"0 4px 24px rgba(255,122,46,0.55),inset 0 1px 0 rgba(255,255,255,0.18)",textShadow:"0 1px 3px rgba(0,0,0,0.25)",border:"none"}}>✏️ {t.edit}</button>}
            {/* Print dropdown */}
            <div style={{position:"relative"}}>
              <button className="btn" onClick={()=>{setShowPrintMenu(p=>!p);setShowJobMenu(false);}} style={{background:"linear-gradient(135deg,#1d4ed8,#7c3aed)",color:"#fff",padding:"13px 16px",fontSize:15,fontWeight:700,borderRadius:12,boxShadow:"0 4px 20px rgba(99,102,241,0.45),inset 0 1px 0 rgba(255,255,255,0.15)",border:"none",gap:6,display:"flex",alignItems:"center"}}>🖨️ Print <span style={{fontSize:12}}>▾</span></button>
              {showPrintMenu&&(
                <>
                  <div style={{position:"fixed",inset:0,zIndex:199}} onClick={()=>setShowPrintMenu(false)}/>
                  <div style={{position:"absolute",top:"110%",left:0,zIndex:200,background:"var(--surface2)",border:"1px solid var(--border2)",borderRadius:14,padding:"6px 4px",display:"flex",flexDirection:"column",gap:2,minWidth:180,boxShadow:"var(--shadow-lg)"}}>
                    <button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px"}} onClick={()=>{setShowPrintMenu(false);printJobCardSheet(job,items,settings);}}>📄 {t.wsJobSheet||"Job Sheet"}</button>
                    <button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px"}} onClick={()=>{setShowPrintMenu(false);openLabelWindow({mode:"workshop",shopName:settings?.shop_name||"Workshop",primaryId:`JOB #${job.id||""}`,qrData:String(job.id||""),make:job.vehicle_make||"",model:job.vehicle_model||"",dateIn:job.date_in||new Date().toLocaleDateString(),reg:job.vehicle_reg||"",customerName:job.customer_name||"",mechanic:job.mechanic||"",complaint:job.complaint||"",widthMm:settings?.label_width_mm||98,heightMm:settings?.label_height_mm||45});}}>🏷️ {t.wsLabel||"Label"}</button>
                  </div>
                </>
              )}
            </div>
            <button className="btn btn-ghost btn-sm" onClick={()=>{setShowJobMenu(p=>!p);setShowPrintMenu(false);}} style={{minWidth:44,fontSize:20,padding:"6px 14px",borderRadius:12,border:"1px solid var(--border2)"}}>⋯</button>
            {showJobMenu&&(
              <>
                <div style={{position:"fixed",inset:0,zIndex:199}} onClick={()=>setShowJobMenu(false)}/>
                <div style={{position:"absolute",top:"110%",right:0,zIndex:200,background:"var(--surface2)",border:"1px solid var(--border2)",borderRadius:14,padding:"6px 4px",display:"flex",flexDirection:"column",gap:2,minWidth:200,boxShadow:"var(--shadow-lg)"}}>
                  <button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px"}} onClick={()=>{setShowJobMenu(false);setServiceHistModal(true);}}>📋 {t.wsHistory||"History"}{vehicleHistory.length>0?` (${vehicleHistory.length})`:""}</button>
                  <button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px"}} onClick={()=>{setShowJobMenu(false);setDeliveryModal(true);}}>🚗 {t.wsCollect}</button>
                  {onSaveWsBooking&&<button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px",color:"var(--blue)"}} onClick={()=>{setShowJobMenu(false);setNewBooking({complaint:"",preferred_date:""});}}>🗓️ New Booking for this Vehicle</button>}
                  {onSubmitBuyoutOffer&&!buyoutOffer&&<button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px",color:"var(--green)"}} onClick={()=>{setShowJobMenu(false);setBuyoutModal(true);}}>💰 Offer to Buy This Car Instead</button>}
                  {wsRole==="main"&&onMoveJob&&wsProfile?.move_pin&&<button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px",color:"var(--yellow)"}} onClick={()=>{setShowJobMenu(false);setMovePinVal("");setMovePinErr("");setMovePinOpen(true);}}>🔀 {t.wsMove}</button>}
                  <button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px"}} onClick={()=>{setShowJobMenu(false);const lines=["============================","  VEHICLE INFO","============================",`Plate    : ${job.vehicle_reg||"—"}`,`Make     : ${job.vehicle_make||"—"}`,`Model    : ${job.vehicle_model||"—"}`,`Year     : ${job.vehicle_year||"—"}`,`Color    : ${job.vehicle_color||"—"}`,`Mileage  : ${job.mileage?job.mileage.toLocaleString()+" km":"—"}`,job.vin?`VIN      : ${job.vin}`:"",job.engine_no?`Engine No: ${job.engine_no}`:"","============================"].filter(Boolean).join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([lines],{type:"text/plain"}));a.download=`VehicleInfo_${job.vehicle_reg||job.id}.txt`;a.click();}}>⬇️ {t.wsInfoBtn}</button>
                  {wsRole==="main"&&onDeleteJob&&!wsLocked&&<><div style={{height:1,background:"var(--border)",margin:"4px 8px"}}/><button className="btn btn-ghost btn-sm" style={{justifyContent:"flex-start",padding:"10px 14px",color:"var(--red)"}} onClick={()=>{setShowJobMenu(false);if(window.confirm(`Delete job ${job.id} for ${job.customer_name}?\n\nThis cannot be undone.`))onDeleteJob();}}>🗑 {t.delete}</button></>}
                </div>
              </>
            )}
          </div>
          {/* ── Buyout offer status ── */}
          {buyoutOffer&&(
            <div style={{marginBottom:14,padding:"12px 14px",borderRadius:10,
              background: buyoutOffer.status==="pending_confirmation" ? "rgba(251,191,36,.12)" : "rgba(52,211,153,.12)",
              border: `1px solid ${buyoutOffer.status==="pending_confirmation" ? "rgba(251,191,36,.35)" : "rgba(52,211,153,.35)"}`}}>
              {buyoutOffer.status==="pending_confirmation" ? (
                wsRole!=="mechanic" ? (
                  <>
                    <div style={{fontWeight:700,fontSize:13,marginBottom:8}}>⏳ Buyout offer awaiting your confirmation — R{(+buyoutOffer.price||0).toLocaleString()}</div>
                    <button className="btn btn-primary btn-sm" disabled={buyoutConfirming} onClick={handleConfirmBuyout}>
                      {buyoutConfirming?"Confirming…":"✅ Confirm this price"}
                    </button>
                  </>
                ) : (
                  <div style={{fontWeight:700,fontSize:13}}>⏳ Offer of R{(+buyoutOffer.price||0).toLocaleString()} sent to main/manager for confirmation — don't tell the customer yet.</div>
                )
              ) : (
                <>
                  <div style={{fontWeight:700,fontSize:13}}>✅ You may offer R{(+buyoutOffer.price||0).toLocaleString()} to the customer — awaiting Car Sales review.</div>
                  {buyoutPriceEditor}
                </>
              )}
            </div>
          )}
          {/* ── Online Booking Source ── */}
          {sourceBooking&&(
            <div style={{marginBottom:14}}>
              {/* Collapsed pill */}
              <button onClick={()=>setShowBookingDetails(p=>!p)}
                style={{display:"flex",alignItems:"center",gap:8,width:"100%",padding:"7px 12px",background:"rgba(96,165,250,.08)",border:"1px solid rgba(96,165,250,.28)",borderRadius:8,cursor:"pointer",textAlign:"left"}}>
                <span style={{fontSize:13}}>🌐</span>
                <span style={{fontWeight:600,fontSize:12,color:"var(--blue)",flex:1}}>
                  Online Booking
                  {sourceBooking.customer_name&&<span style={{fontWeight:400,color:"var(--text2)",marginLeft:6}}>{sourceBooking.customer_name}</span>}
                  <span style={{fontWeight:400,color:"var(--text3)",marginLeft:6}}>· 📅 {sourceBooking.preferred_date||"no date selected"}</span>
                </span>
                <span style={{fontSize:11,color:"var(--text3)"}}>{showBookingDetails?"▲":"▼"}</span>
              </button>
              {/* Expanded details */}
              {showBookingDetails&&(
                <div style={{marginTop:6,padding:"12px 14px",background:"rgba(96,165,250,.07)",border:"1px solid rgba(96,165,250,.25)",borderRadius:8}}>
                  <div style={{display:"flex",flexWrap:"wrap",gap:10,alignItems:"flex-start"}}>
                    <div style={{flex:1,minWidth:160}}>
                      <div style={{fontWeight:700,fontSize:14,marginBottom:2}}>{sourceBooking.customer_name}</div>
                      {sourceBooking.customer_phone&&<div style={{fontSize:13,color:"var(--text2)",marginBottom:2}}>{sourceBooking.customer_phone}</div>}
                      {sourceBooking.customer_email&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:2}}>{sourceBooking.customer_email}</div>}
                      <div style={{fontSize:12,color:sourceBooking.preferred_date?"var(--blue)":"var(--text3)",marginTop:4}}>
                        📅 {sourceBooking.preferred_date?`Preferred: ${sourceBooking.preferred_date}`:"No preferred date selected"}
                      </div>
                      {sourceBooking.complaint&&<div style={{fontSize:12,color:"var(--text2)",marginTop:6,padding:"6px 10px",background:"var(--surface2)",borderRadius:6}}>🔧 {sourceBooking.complaint}</div>}
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:6,flexShrink:0}}>
                      {sourceBooking.customer_phone&&(
                        <a href={`tel:${sourceBooking.customer_phone}`}
                          style={{display:"flex",alignItems:"center",gap:6,padding:"7px 14px",background:"rgba(96,165,250,.15)",border:"1px solid rgba(96,165,250,.3)",borderRadius:8,textDecoration:"none",color:"var(--blue)",fontWeight:600,fontSize:13}}>
                          📞 Call
                        </a>
                      )}
                      {sourceBooking.customer_phone&&(
                        <a href={waLink(sourceBooking.customer_phone,`Hi ${(sourceBooking.customer_name||"").split(" ")[0]||"there"}, regarding your ${sourceBooking.vehicle_reg||job.vehicle_reg||"vehicle"} booking — `)}
                          target="_blank" rel="noreferrer"
                          style={{display:"flex",alignItems:"center",gap:6,padding:"7px 14px",background:"rgba(37,211,102,.12)",border:"1px solid rgba(37,211,102,.3)",borderRadius:8,textDecoration:"none",color:"#25D366",fontWeight:600,fontSize:13}}>
                          📱 WhatsApp
                        </a>
                      )}
                    </div>
                  </div>
                  {[sourceBooking.photo_1,sourceBooking.photo_2,sourceBooking.photo_3].filter(Boolean).length>0&&(
                    <div style={{display:"flex",gap:6,marginTop:10,flexWrap:"wrap"}}>
                      {[sourceBooking.photo_1,sourceBooking.photo_2,sourceBooking.photo_3].filter(Boolean).map((url,i)=>(
                        <a key={i} href={url} target="_blank" rel="noreferrer">
                          <img src={url} alt={`photo ${i+1}`} style={{width:64,height:64,objectFit:"cover",borderRadius:7,border:"1px solid var(--border)",cursor:"zoom-in"}}
                            onError={e=>{e.target.style.display="none";}}/>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Profile Photos ── */}
          <div style={{marginBottom:16,background:"var(--surface2)",borderRadius:14,padding:"12px 14px"}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
              <div style={{fontSize:11,color:"var(--text2)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em"}}>📸 {t.wsProfilePhotos||"Profile Photos"}</div>
              {vehicleRecord&&(
                <button onClick={()=>setEditPhotos(p=>!p)} style={{
                  fontSize:12,padding:"7px 16px",border:"none",borderRadius:10,cursor:"pointer",fontWeight:700,
                  background:editPhotos?"linear-gradient(135deg,#059669,#34d399)":"linear-gradient(135deg,#7c3aed,#db2777)",
                  color:"#fff",
                  boxShadow:editPhotos?"0 3px 14px rgba(52,211,153,0.45),inset 0 1px 0 rgba(255,255,255,0.15)":"0 3px 14px rgba(124,58,237,0.45),inset 0 1px 0 rgba(255,255,255,0.15)",
                  textShadow:"0 1px 2px rgba(0,0,0,0.2)",letterSpacing:"0.3px",
                }}>
                  {editPhotos?`✓ ${t.wsDoneEditing||"Done"}`:`✏️ ${t.wsEditPhotos||"Edit Photos"}`}
                </button>
              )}
            </div>
            {editPhotos&&vehicleRecord?(
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:10,maxWidth:960}}>
                {VEH_PHOTO_ANGLES.map(({field,key,label})=>(
                  <VehiclePhotoUploader key={field} label={label} url={vehiclePhotos[key]}
                    vehicleId={vehicleRecord.id} make={vehicleRecord.make||"vehicle"}
                    reg={vehicleRecord.reg||job.vehicle_reg} viewName={key}
                    bucket="cars_parts"
                    onChange={url=>handleVehiclePhotoChange(field,key,url)}/>
                ))}
              </div>
            ):(()=>{
              const allPhotos=VEH_PHOTO_ANGLES.map(({key,label})=>({url:vehiclePhotos[key],label}));
              const hasAny=allPhotos.some(p=>p.url);
              return (
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:10}}>
                  {allPhotos.map(({url,label},i)=>url?(
                    <div key={label} style={{position:"relative",borderRadius:10,overflow:"hidden",background:"var(--surface3)",aspectRatio:"4/3",cursor:"zoom-in",boxShadow:"0 2px 8px rgba(0,0,0,.18)"}}
                      onClick={()=>setPhotoLightbox(allPhotos.filter(p=>p.url).findIndex(p=>p.label===label))}>
                      <DriveImg url={url} alt={label} style={{width:"100%",height:"100%",objectFit:"cover",display:"block"}}/>
                      {vehDamageChecks[label.toLowerCase()]?.panels?.some(x=>x.damaged)&&(
                        <div style={{position:"absolute",top:3,left:3,background:"rgba(200,0,0,.75)",color:"#fff",fontSize:9,borderRadius:4,padding:"1px 4px"}}>⚠️</div>
                      )}
                      <div style={{position:"absolute",bottom:0,left:0,right:0,background:"linear-gradient(transparent,rgba(0,0,0,.6))",color:"#fff",textAlign:"center",fontSize:10,padding:"10px 0 4px",fontWeight:700,letterSpacing:".04em"}}>{label}</div>
                    </div>
                  ):(
                    <div key={label} onClick={vehicleRecord?()=>setEditPhotos(true):undefined}
                      style={{aspectRatio:"4/3",borderRadius:10,border:"2px dashed var(--border2)",background:"var(--surface)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:4,cursor:vehicleRecord?"pointer":"default",opacity:.7}}>
                      <span style={{fontSize:22}}>📷</span>
                      <span style={{fontSize:10,color:"var(--text3)",fontWeight:600}}>{label}</span>
                    </div>
                  ))}
                </div>
              );
            })()}
            {!vehicleRecord&&<div style={{fontSize:12,color:"var(--text3)",textAlign:"center",padding:"8px 0"}}>{t.wsNoPhotos||"No photos — tap Edit Photos to add"}</div>}
            {job.vin&&job.vin.length>=12&&(
              <div style={{display:"flex",justifyContent:"flex-end",marginTop:8}}>
                <button
                  onClick={()=>{ setMatchModelSearch((job.vehicle_model||job.vehicle_make||"").trim()); setMatchModelOpen(true); }}
                  style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:"var(--blue)",
                    background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.35)",borderRadius:20,
                    padding:"4px 12px",cursor:"pointer",letterSpacing:".02em"}}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                  </svg>
                  Match Model Code
                </button>
              </div>
            )}
          </div>

          {/* ── Car Details ── */}
          <div style={{marginBottom:12,borderRadius:12,overflow:"hidden",boxShadow:"0 2px 10px rgba(0,0,0,.12)"}}>
            <div style={{background:"linear-gradient(135deg,#1e3a5f,#2563eb)",padding:"8px 14px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <span style={{fontSize:15}}>🚗</span>
                <span style={{fontSize:11,fontWeight:800,color:"#fff",textTransform:"uppercase",letterSpacing:".1em"}}>Car Details</span>
              </div>
              <div style={{display:"flex",gap:6,alignItems:"center"}}>
                {wsRole!=="mechanic"&&<button onClick={()=>setEditJob(true)} style={{fontSize:11,padding:"4px 12px",background:"rgba(255,255,255,.2)",border:"1px solid rgba(255,255,255,.35)",borderRadius:8,cursor:"pointer",color:"#fff",fontWeight:700}}>✏️ Edit</button>}
              </div>
            </div>
            <div style={{padding:"12px 14px",background:"var(--surface2)",borderLeft:"3px solid #2563eb"}}>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(140px,1fr))",gap:8,marginBottom:8}}>
                {[
                  [`🚗 ${t.wsPlate}`, job.vehicle_reg, true],
                  [t.wsMakeModel, `${job.vehicle_make||""} ${job.vehicle_model||""}`.trim()||"—", false],
                  [t.year, job.vehicle_year||"—", false],
                  [t.vehicleColor, job.vehicle_color||"—", false],
                  [t.mileage, job.mileage?`${job.mileage.toLocaleString()} km`:"—", false],
                  [`👷 ${t.mechanic}`, job.mechanic||"—", false],
                  [`📅 ${t.dateIn}`, job.date_in||"—", false],
                  [`📅 ${t.dateOut}`, job.date_out||"—", false],
                ].map(([l,v,mono])=>(
                  <div key={l} style={{background:"var(--surface3)",borderRadius:10,padding:"10px 12px",border:"1px solid var(--border)"}}>
                    <div style={{fontSize:9,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em",marginBottom:5}}>{l}</div>
                    {mono
                      ?<code style={{fontFamily:"DM Mono,monospace",fontWeight:800,fontSize:14,color:"var(--accent)"}}>{v||"—"}</code>
                      :<div style={{fontWeight:700,fontSize:13,color:"var(--text)"}}>{v||"—"}</div>
                    }
                  </div>
                ))}
                {job.engine_no&&(
                  <div style={{background:"var(--surface3)",borderRadius:10,padding:"10px 12px",border:"1px solid var(--border)"}}>
                    <div style={{fontSize:9,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em",marginBottom:5}}>{t.engine} No</div>
                    <code style={{fontFamily:"DM Mono,monospace",fontWeight:800,fontSize:13,color:"var(--text)"}}>{job.engine_no}</code>
                  </div>
                )}
              </div>
              {(vehicleRecord?.licence_disc_expiry||job?.licence_disc_expiry)&&(()=>{
                const exp=vehicleRecord?.licence_disc_expiry||job.licence_disc_expiry;
                const expired=new Date(exp)<new Date();
                return (
                  <div style={{borderRadius:10,padding:"10px 14px",background:expired?"rgba(248,113,113,.1)":"rgba(52,211,153,.08)",border:`1.5px solid ${expired?"rgba(248,113,113,.35)":"rgba(52,211,153,.3)"}`,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
                    <div>
                      <div style={{fontSize:9,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em",marginBottom:4}}>{t.wsLicenceExpiry}</div>
                      <div style={{fontWeight:800,fontSize:14,color:expired?"var(--red)":"var(--green)"}}>{exp} {expired?`⚠️ ${t.wsExpired}`:"✅"}</div>
                    </div>
                    {onSaveWsLicenceRenewal&&(
                      <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:6}}>
                        <button onClick={()=>setRenewalModal(true)}
                          style={{fontSize:11,padding:"6px 14px",background:expired?"rgba(248,113,113,.15)":"rgba(52,211,153,.15)",border:`1px solid ${expired?"rgba(248,113,113,.4)":"rgba(52,211,153,.4)"}`,borderRadius:8,cursor:"pointer",color:expired?"var(--red)":"var(--green)",fontWeight:700,whiteSpace:"nowrap"}}>
                          🪪 {latestRenewal?"Request Again":t.wsRequestRenewal}
                        </button>
                        {latestRenewal&&(
                          <div style={{display:"flex",alignItems:"center",gap:6,fontSize:11,color:"var(--text2)"}}>
                            {renewalStatusBadge(latestRenewal)}
                            {(latestRenewal.sent_to_agent_name||latestRenewal.sent_to_agent_phone) ? (
                              <span>→ <strong style={{color:"var(--text)"}}>{latestRenewal.sent_to_agent_name||"agent"}</strong></span>
                            ) : (latestRenewal.status||"pending")==="pending" ? (
                              <span>not sent to an agent</span>
                            ) : null}
                            <button onClick={()=>setRenewalDocsModal(true)}
                              style={{fontSize:10,padding:"2px 8px",border:"none",borderRadius:10,cursor:"pointer",fontWeight:700,
                                background:(latestRenewal.receipt_url||latestRenewal.new_licence_url)?"var(--green)":"var(--surface3)",
                                color:(latestRenewal.receipt_url||latestRenewal.new_licence_url)?"#fff":"var(--text2)"}}>
                              📎 Docs
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* VIN + Search tools — collapsed by default */}
          {job.vin&&(
            <div style={{marginBottom:12,borderRadius:12,overflow:"hidden",border:"1px solid var(--border)"}}>
              <button onClick={()=>setShowVinSearch(v=>!v)}
                style={{display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",background:"var(--surface2)",border:"none",cursor:"pointer",padding:"10px 14px"}}>
                <span style={{fontSize:12,fontWeight:700,color:"var(--text2)",textTransform:"uppercase",letterSpacing:".06em"}}>🔍 VIN Search &amp; Tools</span>
                <span style={{fontSize:11,color:"var(--text3)",fontWeight:600}}>{showVinSearch?"▲ Hide":"▼ Show"}</span>
              </button>
              {showVinSearch&&(<div style={{padding:"12px 14px",background:"var(--surface2)",borderLeft:"3px solid var(--border2)"}}><>
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8,flexWrap:"wrap"}}>
                  <code style={{fontFamily:"DM Mono,monospace",fontSize:14,fontWeight:700,letterSpacing:"1px",background:"var(--surface2)",padding:"5px 12px",borderRadius:7,border:"1px solid var(--border)"}}>{job.vin}</code>
                  <button onClick={()=>navigator.clipboard.writeText(job.vin).then(()=>alert("VIN copied!"))}
                    style={{fontSize:11,padding:"4px 10px",background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:6,cursor:"pointer",color:"var(--text3)"}}>📋 {t.wsCopy}</button>
                </div>
                {(()=>{
                  const d=decodeVin(job.vin);
                  if(!d) return null;
                  const fields=[
                    {k:'Year',   v:d.year},
                    {k:'Origin', v:d.country},
                    {k:'Make',   v:d.make},
                    d.model ? {k:'Model', v:d.model} : null,
                    d.plant ? {k:'Plant', v:d.plant} : null,
                  ].filter(Boolean);
                  return (
                    <div style={{marginBottom:10,padding:"8px 12px",background:"var(--surface2)",borderRadius:8,border:"1px solid var(--border)"}}>
                      <div style={{fontSize:10,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em",marginBottom:6}}>📡 VIN Decoded</div>
                      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                        {fields.map(f=>(
                          <div key={f.k} style={{fontSize:11,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:6,padding:"3px 9px",lineHeight:1.5}}>
                            <span style={{color:"var(--text3)",marginRight:4}}>{f.k}:</span>
                            <span style={{fontWeight:700,color:"var(--text1)"}}>{f.v}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8}}>
                  {vinSearchLinks.map(lk=>(
                    <a key={lk.label} href={lk.href} target="_blank" rel="noopener noreferrer"
                      onClick={lk.copyVin?()=>navigator.clipboard.writeText(job.vin):undefined}
                      style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"10px 4px",
                        background:lk.bg,border:`1px solid ${lk.color}44`,borderRadius:10,
                        color:lk.color,textDecoration:"none",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
                      <span style={{fontSize:20}}>{lk.icon}</span>
                      <span>{lk.label}</span>
                    </a>
                  ))}
                  <button onClick={()=>{navigator.clipboard.writeText(job.vin);window.open(`https://www.autozoneonline.co.za/t/index?q=${encodeURIComponent(job.vin)}`,"_blank");}}
                    style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"10px 4px",
                      background:"rgba(220,38,38,.12)",border:"1px solid rgba(220,38,38,.3)",borderRadius:10,
                      color:"#dc2626",cursor:"pointer",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
                    <span style={{fontSize:20}}>🔴</span>
                    <span>AutoZone</span>
                  </button>
                  <button onClick={()=>window.open(`https://www.amayama.com/search/?q=${encodeURIComponent(job.vin)}`,"_blank")}
                    style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"10px 4px",
                      background:"rgba(14,165,233,.12)",border:"1px solid rgba(14,165,233,.3)",borderRadius:10,
                      color:"#0ea5e9",cursor:"pointer",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
                    <span style={{fontSize:20}}>🔧</span>
                    <span>Amayama</span>
                  </button>
                  <button onClick={()=>{navigator.clipboard.writeText(job.vin);alert(`VIN copied!\n\nPaste it into WolfOil's VIN field.`);window.open("https://za.wolfoil.com/en-us/oil-finder","_blank");}}
                    style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"10px 4px",
                      background:"rgba(255,122,46,.12)",border:"1px solid rgba(255,122,46,.3)",borderRadius:10,
                      color:"#ff7a2e",cursor:"pointer",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
                    <span style={{fontSize:20}}>🛢️</span>
                    <span>WolfOil</span>
                  </button>
                  <button onClick={()=>{ setMatchModelSearch((job.vehicle_model||job.vehicle_make||"").trim()); setMatchModelOpen(true); }}
                    style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"10px 4px",
                      background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.3)",borderRadius:10,
                      color:"var(--blue)",cursor:"pointer",fontSize:11,fontWeight:600,textAlign:"center",lineHeight:1.3}}>
                    <span style={{fontSize:20}}>🔗</span>
                    <span>Match Model</span>
                  </button>
                </div>
              </></div>)}
            </div>
          )}

        </div>
        </Overlay>
      )}

      {/* Photo lightbox */}
      {photoLightbox!==null&&vehLightboxPhoto&&(()=>{
        const visiblePhotos=vehVisiblePhotos;
        const idx=vehLightboxIdx;
        const photo=vehLightboxPhoto;
        const canNav=visiblePhotos.length>1;
        return(
          <div onClick={()=>setPhotoLightbox(null)}
            style={{position:"fixed",inset:0,background:"rgba(0,0,0,.92)",zIndex:2000,display:"flex",alignItems:"center",justifyContent:"center"}}>
            {/* Close */}
            <button onClick={e=>{e.stopPropagation();setPhotoLightbox(null);}}
              style={{position:"absolute",top:16,right:16,background:"rgba(255,255,255,.15)",border:"none",borderRadius:"50%",width:40,height:40,fontSize:20,cursor:"pointer",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
            {/* Prev arrow */}
            {canNav&&<button onClick={e=>{e.stopPropagation();setPhotoLightbox(idx-1);}}
              style={{position:"absolute",left:16,background:"#555",border:"3px solid #ef4444",borderRadius:"50%",width:48,height:48,fontSize:24,fontWeight:900,cursor:"pointer",color:"#ef4444",display:"flex",alignItems:"center",justifyContent:"center"}}>‹</button>}
            {/* Image + AI panel */}
            <div className="veh-lightbox-row" onClick={e=>e.stopPropagation()}>
              {(()=>{
                const slotKey=photo.label.toLowerCase();
                const result=vehDamageChecks[slotKey];
                return (
                  <div className="veh-lightbox-panel">
                    <a href={`https://www.google.com/searchbyimage?image_url=${encodeURIComponent(photo.url)}${job.vin?`&q=${encodeURIComponent(job.vin+" what year make model")}`:""}`} target="_blank" rel="noopener noreferrer"
                      style={{display:"flex",alignItems:"center",gap:6,marginBottom:10,padding:"7px 12px",borderRadius:8,
                        background:"rgba(66,133,244,.15)",border:"1px solid rgba(66,133,244,.4)",color:"#8ab4ff",
                        textDecoration:"none",fontSize:12,fontWeight:700,width:"fit-content"}}>
                      🔎 Google AI (photo{job.vin?" + VIN":""})
                    </a>
                    {result?(<>
                      <div style={{fontWeight:700,fontSize:13,marginBottom:6}}>🔍 AI damage read</div>
                      {result.panels?.map((p,i)=>(
                        <div key={i} style={{display:"flex",gap:8,alignItems:"flex-start",padding:"3px 0"}}>
                          <span style={{flexShrink:0}}>{p.damaged?"🔴":"⚪"}</span>
                          <div><b>{p.panel}</b>{p.note?` — ${p.note}`:""}</div>
                        </div>
                      ))}
                      {result.overall_note&&<div style={{marginTop:6,color:"rgba(255,255,255,.7)",fontStyle:"italic"}}>{result.overall_note}</div>}
                      <div style={{marginTop:6,fontSize:10,color:"rgba(255,255,255,.5)"}}>AI quoting assist, not a certified inspection · checked {result.checked_at?new Date(result.checked_at).toLocaleString():""}</div>
                      <button className="btn btn-ghost btn-sm" style={{marginTop:8}} onClick={()=>checkVehiclePhotoDamage(slotKey,photo.url,true)}>🔄 Re-check</button>
                    </>):vehDamageLoading?(
                      <div style={{display:"flex",alignItems:"center",gap:8}}>
                        <div style={{width:14,height:14,border:"2px solid rgba(255,255,255,.3)",borderTop:"2px solid #fff",borderRadius:"50%",animation:"spin .8s linear infinite"}}/>
                        Analyzing photo…
                      </div>
                    ):vehDamageError?(<>
                      <div style={{color:"#ff8a8a",marginBottom:8}}>⚠️ {vehDamageError}</div>
                      <button className="btn btn-ghost btn-sm" onClick={()=>checkVehiclePhotoDamage(slotKey,photo.url)}>Retry</button>
                    </>):(
                      <button className="btn btn-primary btn-sm" onClick={()=>checkVehiclePhotoDamage(slotKey,photo.url)}>🔍 Check for damage</button>
                    )}
                  </div>
                );
              })()}
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:10,minWidth:0}}>
                <div className="veh-lightbox-imgwrap" style={{position:"relative",display:"inline-block"}}>
                  <img src={photo.url} alt={photo.label}
                    onClick={e=>{
                      e.stopPropagation();
                      const rect=e.currentTarget.getBoundingClientRect();
                      setVehPinDraft({x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height,note:""});
                    }}
                    style={{objectFit:"contain",borderRadius:8,boxShadow:"0 8px 40px rgba(0,0,0,.6)",cursor:"crosshair",display:"block"}}/>
                  {vehPhotoPins.map(p=>(
                    <div key={p.id} style={{position:"absolute",left:`${p.x*100}%`,top:`${p.y*100}%`}}>
                      <div title={p.note} onClick={e=>{e.stopPropagation();setVehOpenPinId(id=>id===p.id?null:p.id);}}
                        style={{width:16,height:16,marginLeft:-8,marginTop:-8,borderRadius:"50%",background:p.source==="ai"?"#f59e0b":"#e11d48",border:"2px solid #fff",boxShadow:p.source==="ai"?"0 0 0 2px rgba(245,158,11,.4)":"0 0 0 2px rgba(225,29,72,.4)",cursor:"pointer"}}/>
                      {vehOpenPinId===p.id&&(
                        <div onClick={e=>e.stopPropagation()}
                          style={{position:"absolute",...(p.y>0.6?{bottom:12}:{top:12}),...(p.x>0.5?{right:-8}:{left:-8}),background:"#1a1a1a",border:"1px solid rgba(255,255,255,.2)",borderRadius:10,padding:10,width:220,boxShadow:"0 8px 24px rgba(0,0,0,.5)",zIndex:6}}>
                          <div style={{fontSize:12,color:"#fff",marginBottom:8}}>{p.source==="ai"&&<span style={{color:"#f59e0b"}}>🤖 AI-detected: </span>}{p.note}</div>
                          <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
                            <button className="btn btn-ghost btn-xs" onClick={()=>deletePin(p,id=>{setVehPhotoPins(ps=>ps.filter(x=>x.id!==id));setVehOpenPinId(null);})}>🗑 Delete</button>
                            <button className="btn btn-primary btn-xs" disabled={isMarkAdded(p)} onClick={()=>addPinToJobItems(p)}>{isMarkAdded(p)?"✓ Added":"➕ Add to job items"}</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {vehPinDraft&&(
                    <div onClick={e=>e.stopPropagation()}
                      style={{position:"absolute",left:`${vehPinDraft.x*100}%`,top:`${vehPinDraft.y*100}%`,transform:"translate(-8px,-8px)",zIndex:5}}>
                      <div style={{width:16,height:16,borderRadius:"50%",background:"#facc15",border:"2px solid #fff"}}/>
                      <div style={{position:"absolute",...(vehPinDraft.y>0.6?{bottom:20}:{top:20}),...(vehPinDraft.x>0.5?{right:0}:{left:0}),background:"#1a1a1a",border:"1px solid rgba(255,255,255,.2)",borderRadius:10,padding:8,width:220,boxShadow:"0 8px 24px rgba(0,0,0,.5)"}}>
                        <textarea autoFocus value={vehPinDraft.note} onChange={e=>setVehPinDraft(d=>({...d,note:e.target.value}))}
                          placeholder="What's needed here?" rows={2}
                          style={{width:"100%",fontSize:12,padding:6,borderRadius:6,border:"1px solid var(--border)",resize:"none",color:"black"}}/>
                        <div style={{display:"flex",gap:6,marginTop:6,justifyContent:"flex-end"}}>
                          <button className="btn btn-ghost btn-xs" onClick={()=>setVehPinDraft(null)}>Cancel</button>
                          <button className="btn btn-primary btn-xs" onClick={saveVehPin} disabled={!vehPinDraft.note.trim()}>Save</button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <div style={{color:"#fff",fontWeight:700,fontSize:14,letterSpacing:".05em"}}>{photo.label} <span style={{opacity:.5,fontWeight:400,fontSize:12}}>{idx+1} / {visiblePhotos.length}</span></div>
                <div style={{color:"rgba(255,255,255,.45)",fontSize:11}}>Click the photo to mark a spot</div>
              </div>
            </div>
            {/* Next arrow */}
            {canNav&&<button onClick={e=>{e.stopPropagation();setPhotoLightbox(idx+1);}}
              style={{position:"absolute",right:16,background:"#555",border:"3px solid #ef4444",borderRadius:"50%",width:48,height:48,fontSize:24,fontWeight:900,cursor:"pointer",color:"#ef4444",display:"flex",alignItems:"center",justifyContent:"center"}}>›</button>}
          </div>
        );
      })()}

      {linePartImgLightbox?.length>0&&<ImgLightbox urls={linePartImgLightbox} onClose={()=>setLinePartImgLightbox(null)}/>}
      {clPhotoView&&<ImgLightbox urls={clPhotoView.urls} startIdx={clPhotoView.startIdx} onClose={()=>setClPhotoView(null)}/>}

      {/* ══ INSPECTION popup ══ */}
      {inspectPopup&&(
        <Overlay onClose={()=>setInspectPopup(false)}>
          <MHead title="✅ Check-in Inspection" onClose={()=>setInspectPopup(false)}/>
          <div style={{overflow:"hidden"}}>
            {checklistLoaded&&(
              <div style={{padding:"8px 14px",borderBottom:"1px solid var(--border)",fontSize:12,color:"var(--text3)",display:"flex",gap:12}}>
                <span>{CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="ok").length} OK</span>
                <span>{CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="issue").length} Issues</span>
                <span>{CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="pending").length} Pending</span>
              </div>
            )}
            {!checklistLoaded?(
              <div style={{padding:24,textAlign:"center",color:"var(--text3)",fontSize:13}}>Loading checklist...</div>
            ):(
              <>
                {CHECKLIST_ITEMS.map(item=>{
                  const cl=checklist[item.key]||{status:"pending",note:"",photo_urls:[]};
                  const photos=clPhotos(cl);
                  return(
                    <div key={item.key} style={{padding:"10px 14px",borderBottom:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:6}}>
                      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                        <span style={{fontSize:16,width:22}}>{item.icon}</span>
                        <span style={{fontSize:13,fontWeight:600,flex:1,minWidth:120}}>{item.label}</span>
                        <div style={{display:"flex",gap:4}}>
                          {[{v:"ok",label:"✓ OK",bg:"rgba(34,197,94,.15)",col:"#22c55e",bdr:"rgba(34,197,94,.4)"},
                            {v:"issue",label:"✗ Issue",bg:"rgba(239,68,68,.15)",col:"#ef4444",bdr:"rgba(239,68,68,.4)"},
                            {v:"na",label:"N/A",bg:"rgba(148,163,184,.1)",col:"#94a3b8",bdr:"rgba(148,163,184,.3)"}
                          ].map(s=>(
                            <button key={s.v} onClick={()=>saveChecklistItem(item.key,{status:s.v})}
                              style={{fontSize:11,padding:"3px 8px",borderRadius:5,cursor:"pointer",whiteSpace:"nowrap",fontWeight:cl.status===s.v?700:400,
                                background:cl.status===s.v?s.bg:"transparent",
                                color:cl.status===s.v?s.col:"var(--text3)",
                                border:`1px solid ${cl.status===s.v?s.bdr:"var(--border)"}`}}>
                              {s.label}
                            </button>
                          ))}
                        </div>
                        <button onClick={()=>clCamRefs.current[item.key]?.click()} title="Add photo"
                          style={{fontSize:11,padding:"3px 8px",borderRadius:5,cursor:"pointer",whiteSpace:"nowrap",
                            background:photos.length?"rgba(96,165,250,.15)":"transparent",
                            color:photos.length?"var(--blue)":"var(--text3)",
                            border:`1px solid ${photos.length?"rgba(96,165,250,.3)":"var(--border)"}`}}>
                          {clUploading[item.key]?"⏳":photos.length?`📷 +${photos.length}`:"📷"}
                        </button>
                        <input type="file" accept="image/*" capture="environment" style={{display:"none"}}
                          ref={el=>clCamRefs.current[item.key]=el}
                          onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;const fr=new FileReader();fr.onload=ev=>uploadChecklistPhoto(item.key,ev.target.result);fr.readAsDataURL(file);}}/>
                        {photos.map((url,pi)=>(
                          <div key={url+pi} style={{position:"relative",flexShrink:0}}>
                            <img src={toImgUrl(url)} alt="check" onClick={()=>setClPhotoView({urls:photos,startIdx:pi})}
                              style={{width:34,height:34,objectFit:"cover",borderRadius:5,cursor:"pointer",border:"1px solid var(--border)",display:"block"}}
                              referrerPolicy="no-referrer"
                              onError={e=>{const m=url.match(/thumbnail[?]id=([^&]+)/)||url.match(/[?&]id=([^&]+)/)||url.match(/file\/d\/([^/?]+)/);if(m&&!e.target.src.includes("uc?export=view")){e.target.src=`https://drive.google.com/uc?export=view&id=${m[1]}`;} else {e.target.style.display="none";}}}/>
                            <button title="Delete photo"
                              onClick={e=>{ e.stopPropagation(); removeChecklistPhoto(item.key,url); }}
                              style={{position:"absolute",top:-6,right:-6,width:16,height:16,borderRadius:"50%",border:"none",cursor:"pointer",background:"var(--red)",color:"#fff",fontSize:10,fontWeight:800,lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center",padding:0,boxShadow:"0 1px 4px rgba(0,0,0,.35)"}}>✕</button>
                          </div>
                        ))}
                      </div>
                      <input className="inp" placeholder="Note (optional)..." value={cl.note}
                        onChange={e=>setChecklist(p=>({...p,[item.key]:{...cl,note:e.target.value}}))}
                        onBlur={e=>{if(e.target.value!==(checklist[item.key]?.note||""))saveChecklistItem(item.key,{note:e.target.value});else if(cl.status!=="pending"||cl.note)saveChecklistItem(item.key,{note:e.target.value});}}
                        style={{fontSize:12,padding:"4px 8px"}}/>
                    </div>
                  );
                })}
                <div style={{padding:"10px 14px",display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:12,color:"var(--text3)",flexWrap:"wrap",gap:8}}>
                  <span>{CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="ok").length} OK · {CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="issue").length} Issues · {CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="na").length} N/A · {CHECKLIST_ITEMS.filter(i=>(checklist[i.key]?.status||"pending")==="pending").length} Pending</span>
                  <button className="btn btn-ghost btn-sm" onClick={()=>printChecklistReport(job,checklist,settings,removedParts,otherDamage)}>🖨️ Print Report</button>
                </div>

                {/* ══ Other Damage — freeform items found during inspection, add as many as needed ══ */}
                <div style={{borderTop:"6px solid var(--bg)",padding:"12px 14px 14px"}}>
                  <div style={{fontSize:13,fontWeight:700,marginBottom:8,display:"flex",alignItems:"center",gap:6}}>
                    🩹 Other Damage <span style={{fontWeight:400,color:"var(--text3)",fontSize:11}}>({otherDamage.length})</span>
                  </div>
                  <div style={{display:"flex",gap:6,marginBottom:10}}>
                    <input className="inp" placeholder="Damage description (e.g. Scratch on rear bumper)…" value={newOdDesc}
                      onChange={e=>setNewOdDesc(e.target.value)}
                      onKeyDown={e=>e.key==="Enter"&&addOtherDamage()}
                      style={{fontSize:12,padding:"6px 8px",flex:1}}/>
                    <button className="btn btn-primary btn-sm" disabled={!newOdDesc.trim()} onClick={addOtherDamage}>+ Add</button>
                  </div>
                  {!otherDamageLoaded?(
                    <div style={{padding:12,textAlign:"center",color:"var(--text3)",fontSize:12}}>Loading…</div>
                  ):otherDamage.length===0?(
                    <div style={{padding:12,textAlign:"center",color:"var(--text3)",fontSize:12}}>No other damage recorded yet.</div>
                  ):(
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {otherDamage.map(od=>{
                        const photos=Array.isArray(od.photo_urls)?od.photo_urls:[];
                        return (
                          <div key={od.id} style={{padding:"8px 10px",borderRadius:8,background:"var(--surface2)",border:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:6}}>
                            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                              <span style={{fontSize:13,fontWeight:600,flex:1,minWidth:120}}>{od.description}</span>
                              <button onClick={()=>odCamRefs.current[od.id]?.click()} title="Add photo"
                                style={{fontSize:11,padding:"3px 8px",borderRadius:5,cursor:"pointer",whiteSpace:"nowrap",
                                  background:photos.length?"rgba(96,165,250,.15)":"transparent",
                                  color:photos.length?"var(--blue)":"var(--text3)",
                                  border:`1px solid ${photos.length?"rgba(96,165,250,.3)":"var(--border)"}`}}>
                                {odUploading[od.id]?"⏳":photos.length?`📷 +${photos.length}`:"📷"}
                              </button>
                              <input type="file" accept="image/*" capture="environment" style={{display:"none"}}
                                ref={el=>odCamRefs.current[od.id]=el}
                                onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;const fr=new FileReader();fr.onload=ev=>uploadOtherDamagePhoto(od,ev.target.result);fr.readAsDataURL(file);}}/>
                              {photos.map((url,pi)=>(
                                <div key={url+pi} style={{position:"relative",flexShrink:0}}>
                                  <img src={toImgUrl(url)} alt="damage" onClick={()=>setOdPhotoView({urls:photos,startIdx:pi})}
                                    style={{width:34,height:34,objectFit:"cover",borderRadius:5,cursor:"pointer",border:"1px solid var(--border)",display:"block"}}
                                    referrerPolicy="no-referrer"
                                    onError={e=>{const m=url.match(/thumbnail[?]id=([^&]+)/)||url.match(/[?&]id=([^&]+)/)||url.match(/file\/d\/([^/?]+)/);if(m&&!e.target.src.includes("uc?export=view")){e.target.src=`https://drive.google.com/uc?export=view&id=${m[1]}`;} else {e.target.style.display="none";}}}/>
                                  <button title="Delete photo"
                                    onClick={e=>{ e.stopPropagation(); removeOtherDamagePhoto(od,url); }}
                                    style={{position:"absolute",top:-6,right:-6,width:16,height:16,borderRadius:"50%",border:"none",cursor:"pointer",background:"var(--red)",color:"#fff",fontSize:10,fontWeight:800,lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center",padding:0,boxShadow:"0 1px 4px rgba(0,0,0,.35)"}}>✕</button>
                                </div>
                              ))}
                              <button title="Remove from list" onClick={()=>deleteOtherDamage(od)}
                                style={{marginLeft:"auto",fontSize:11,padding:"3px 8px",borderRadius:5,cursor:"pointer",background:"transparent",color:"var(--red)",border:"1px solid rgba(239,68,68,.3)"}}>🗑</button>
                            </div>
                            <input className="inp" placeholder="Note (optional)…" value={od.note||""}
                              onChange={e=>setOtherDamage(p=>p.map(r=>r.id===od.id?{...r,note:e.target.value}:r))}
                              onBlur={e=>saveOtherDamageField(od.id,{note:e.target.value})}
                              style={{fontSize:12,padding:"4px 8px"}}/>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* ══ Removed / Old Parts — photo + memo record of what came off the car ══ */}
                <div style={{borderTop:"6px solid var(--bg)",padding:"12px 14px 14px"}}>
                  <div style={{fontSize:13,fontWeight:700,marginBottom:8,display:"flex",alignItems:"center",gap:6}}>
                    🔧 Removed Parts <span style={{fontWeight:400,color:"var(--text3)",fontSize:11}}>({removedParts.length})</span>
                  </div>
                  <div style={{display:"flex",gap:6,marginBottom:10}}>
                    <input className="inp" placeholder="Old part name (e.g. Front brake pads)…" value={newRpName}
                      onChange={e=>setNewRpName(e.target.value)}
                      onKeyDown={e=>e.key==="Enter"&&addRemovedPart()}
                      style={{fontSize:12,padding:"6px 8px",flex:1}}/>
                    <button className="btn btn-primary btn-sm" disabled={!newRpName.trim()} onClick={addRemovedPart}>+ Add</button>
                  </div>
                  {!removedPartsLoaded?(
                    <div style={{padding:12,textAlign:"center",color:"var(--text3)",fontSize:12}}>Loading…</div>
                  ):removedParts.length===0?(
                    <div style={{padding:12,textAlign:"center",color:"var(--text3)",fontSize:12}}>No removed parts recorded yet.</div>
                  ):(
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {removedParts.map(rp=>{
                        const photos=Array.isArray(rp.photo_urls)?rp.photo_urls:[];
                        return (
                          <div key={rp.id} style={{padding:"8px 10px",borderRadius:8,background:"var(--surface2)",border:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:6}}>
                            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                              <span style={{fontSize:13,fontWeight:600,flex:1,minWidth:120}}>{rp.part_name}</span>
                              <button onClick={()=>rpCamRefs.current[rp.id]?.click()} title="Add photo"
                                style={{fontSize:11,padding:"3px 8px",borderRadius:5,cursor:"pointer",whiteSpace:"nowrap",
                                  background:photos.length?"rgba(96,165,250,.15)":"transparent",
                                  color:photos.length?"var(--blue)":"var(--text3)",
                                  border:`1px solid ${photos.length?"rgba(96,165,250,.3)":"var(--border)"}`}}>
                                {rpUploading[rp.id]?"⏳":photos.length?`📷 +${photos.length}`:"📷"}
                              </button>
                              <input type="file" accept="image/*" capture="environment" style={{display:"none"}}
                                ref={el=>rpCamRefs.current[rp.id]=el}
                                onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;const fr=new FileReader();fr.onload=ev=>uploadRemovedPartPhoto(rp,ev.target.result);fr.readAsDataURL(file);}}/>
                              {photos.map((url,pi)=>(
                                <div key={url+pi} style={{position:"relative",flexShrink:0}}>
                                  <img src={toImgUrl(url)} alt="removed part" onClick={()=>setRpPhotoView({urls:photos,startIdx:pi})}
                                    style={{width:34,height:34,objectFit:"cover",borderRadius:5,cursor:"pointer",border:"1px solid var(--border)",display:"block"}}
                                    referrerPolicy="no-referrer"
                                    onError={e=>{const m=url.match(/thumbnail[?]id=([^&]+)/)||url.match(/[?&]id=([^&]+)/)||url.match(/file\/d\/([^/?]+)/);if(m&&!e.target.src.includes("uc?export=view")){e.target.src=`https://drive.google.com/uc?export=view&id=${m[1]}`;} else {e.target.style.display="none";}}}/>
                                  <button title="Delete photo"
                                    onClick={e=>{ e.stopPropagation(); removeRemovedPartPhoto(rp,url); }}
                                    style={{position:"absolute",top:-6,right:-6,width:16,height:16,borderRadius:"50%",border:"none",cursor:"pointer",background:"var(--red)",color:"#fff",fontSize:10,fontWeight:800,lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center",padding:0,boxShadow:"0 1px 4px rgba(0,0,0,.35)"}}>✕</button>
                                </div>
                              ))}
                              <button title="Remove from list" onClick={()=>deleteRemovedPart(rp)}
                                style={{marginLeft:"auto",fontSize:11,padding:"3px 8px",borderRadius:5,cursor:"pointer",background:"transparent",color:"var(--red)",border:"1px solid rgba(239,68,68,.3)"}}>🗑</button>
                            </div>
                            <input className="inp" placeholder="Memo (optional)…" value={rp.note||""}
                              onChange={e=>setRemovedParts(p=>p.map(r=>r.id===rp.id?{...r,note:e.target.value}:r))}
                              onBlur={e=>saveRemovedPartField(rp.id,{note:e.target.value})}
                              style={{fontSize:12,padding:"4px 8px"}}/>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </Overlay>
      )}
      {rpPhotoView&&<ImgLightbox urls={rpPhotoView.urls} startIdx={rpPhotoView.startIdx} onClose={()=>setRpPhotoView(null)}/>}
      {odPhotoView&&<ImgLightbox urls={odPhotoView.urls} startIdx={odPhotoView.startIdx} onClose={()=>setOdPhotoView(null)}/>}

      {/* ══ PHOTO LIGHTBOX (global) ══ */}
      {viewPhoto&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.88)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center"}} onClick={()=>setViewPhoto(null)}>
          <div style={{position:"relative",display:"inline-block"}} onClick={e=>e.stopPropagation()}>
            <img src={toImgUrl(viewPhoto.url)} alt="preview"
              onClick={e=>{
                const rect=e.currentTarget.getBoundingClientRect();
                setJobPinDraft({x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height,note:""});
              }}
              style={{maxWidth:"95vw",maxHeight:"90vh",objectFit:"contain",borderRadius:8,cursor:"crosshair",display:"block"}} referrerPolicy="no-referrer"/>
            {jobPhotoPins.map(p=>(
              <div key={p.id} style={{position:"absolute",left:`${p.x*100}%`,top:`${p.y*100}%`}}>
                <div title={p.note} onClick={e=>{e.stopPropagation();setJobOpenPinId(id=>id===p.id?null:p.id);}}
                  style={{width:16,height:16,marginLeft:-8,marginTop:-8,borderRadius:"50%",background:p.source==="ai"?"#f59e0b":"#e11d48",border:"2px solid #fff",boxShadow:p.source==="ai"?"0 0 0 2px rgba(245,158,11,.4)":"0 0 0 2px rgba(225,29,72,.4)",cursor:"pointer"}}/>
                {jobOpenPinId===p.id&&(
                  <div onClick={e=>e.stopPropagation()}
                    style={{position:"absolute",...(p.y>0.6?{bottom:12}:{top:12}),...(p.x>0.5?{right:-8}:{left:-8}),background:"#1a1a1a",border:"1px solid rgba(255,255,255,.2)",borderRadius:10,padding:10,width:220,boxShadow:"0 8px 24px rgba(0,0,0,.5)",zIndex:6}}>
                    <div style={{fontSize:12,color:"#fff",marginBottom:8}}>{p.source==="ai"&&<span style={{color:"#f59e0b"}}>🤖 AI-detected: </span>}{p.note}</div>
                    <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
                      <button className="btn btn-ghost btn-xs" onClick={()=>deletePin(p,id=>{setJobPhotoPins(ps=>ps.filter(x=>x.id!==id));setJobOpenPinId(null);})}>🗑 Delete</button>
                      <button className="btn btn-primary btn-xs" disabled={isMarkAdded(p)} onClick={()=>addPinToJobItems(p)}>{isMarkAdded(p)?"✓ Added":"➕ Add to job items"}</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {jobPinDraft&&(
              <div style={{position:"absolute",left:`${jobPinDraft.x*100}%`,top:`${jobPinDraft.y*100}%`,transform:"translate(-8px,-8px)",zIndex:5}}>
                <div style={{width:16,height:16,borderRadius:"50%",background:"#facc15",border:"2px solid #fff"}}/>
                <div style={{position:"absolute",...(jobPinDraft.y>0.6?{bottom:20}:{top:20}),...(jobPinDraft.x>0.5?{right:0}:{left:0}),background:"#1a1a1a",border:"1px solid rgba(255,255,255,.2)",borderRadius:10,padding:8,width:220,boxShadow:"0 8px 24px rgba(0,0,0,.5)"}}>
                  <textarea autoFocus value={jobPinDraft.note} onChange={e=>setJobPinDraft(d=>({...d,note:e.target.value}))}
                    placeholder="What's needed here?" rows={2}
                    style={{width:"100%",fontSize:12,padding:6,borderRadius:6,border:"1px solid var(--border)",resize:"none",color:"black"}}/>
                  <div style={{display:"flex",gap:6,marginTop:6,justifyContent:"flex-end"}}>
                    <button className="btn btn-ghost btn-xs" onClick={()=>setJobPinDraft(null)}>Cancel</button>
                    <button className="btn btn-primary btn-xs" onClick={saveJobPin} disabled={!jobPinDraft.note.trim()}>Save</button>
                  </div>
                </div>
              </div>
            )}
          </div>
          <button style={{position:"absolute",top:16,right:20,background:"rgba(255,255,255,.15)",border:"none",color:"#fff",borderRadius:"50%",width:36,height:36,fontSize:18,cursor:"pointer"}} onClick={()=>setViewPhoto(null)}>✕</button>
          <a href={viewPhoto.url} target="_blank" rel="noreferrer" style={{position:"absolute",bottom:20,left:"50%",transform:"translateX(-50%)",background:"rgba(255,255,255,.15)",color:"#fff",padding:"8px 20px",borderRadius:20,fontSize:13,textDecoration:"none"}} onClick={e=>e.stopPropagation()}>Open in Drive ↗</a>
          <div style={{position:"absolute",bottom:70,left:"50%",transform:"translateX(-50%)",width:"min(90vw,420px)",maxHeight:"40vh",overflowY:"auto",background:"rgba(20,20,20,.92)",borderRadius:12,padding:"14px 16px",color:"#fff",fontSize:12.5}} onClick={e=>e.stopPropagation()}>
            {viewPhoto.ai_damage_check?(<>
              <div style={{fontWeight:700,fontSize:13,marginBottom:8}}>🔍 AI damage read</div>
              {viewPhoto.ai_damage_check.panels?.map((p,i)=>(
                <div key={i} style={{display:"flex",gap:8,alignItems:"flex-start",padding:"4px 0",borderBottom:i<viewPhoto.ai_damage_check.panels.length-1?"1px solid rgba(255,255,255,.12)":"none"}}>
                  <span style={{flexShrink:0}}>{p.damaged?"🔴":"⚪"}</span>
                  <div><b>{p.panel}</b>{p.note?` — ${p.note}`:""}</div>
                </div>
              ))}
              {viewPhoto.ai_damage_check.overall_note&&<div style={{marginTop:8,color:"rgba(255,255,255,.7)",fontStyle:"italic"}}>{viewPhoto.ai_damage_check.overall_note}</div>}
              <div style={{marginTop:8,fontSize:10,color:"rgba(255,255,255,.5)"}}>AI quoting assist, not a certified inspection · checked {viewPhoto.ai_damage_checked_at?new Date(viewPhoto.ai_damage_checked_at).toLocaleString():""}</div>
              <button className="btn btn-ghost btn-sm" style={{marginTop:8}} onClick={()=>checkPhotoDamage(viewPhoto,true)}>🔄 Re-check</button>
            </>):damageCheckLoading?(
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <div style={{width:14,height:14,border:"2px solid rgba(255,255,255,.3)",borderTop:"2px solid #fff",borderRadius:"50%",animation:"spin .8s linear infinite"}}/>
                Analyzing photo…
              </div>
            ):damageCheckError?(<>
              <div style={{color:"#ff8a8a",marginBottom:8}}>⚠️ {damageCheckError}</div>
              <button className="btn btn-ghost btn-sm" onClick={()=>checkPhotoDamage(viewPhoto)}>Retry</button>
            </>):(
              <button className="btn btn-primary btn-sm" onClick={()=>checkPhotoDamage(viewPhoto)}>🔍 Check for damage</button>
            )}
          </div>
        </div>
      )}

      {/* ══ PHOTO/DOCS popup ══ */}
      {docsPopup&&(
        <Overlay onClose={()=>setDocsPopup(false)}>
          <MHead title="📷 Photos &amp; Docs" onClose={()=>setDocsPopup(false)}/>
          <div style={{display:"flex",gap:6,padding:"8px 14px",borderBottom:"1px solid var(--border)"}}>
            {["photos","docs"].map(tid=>(
              <button key={tid} onClick={()=>setDocsPopupTab(tid)} style={{
                flex:1,padding:"7px 4px",border:"none",borderRadius:8,cursor:"pointer",
                fontSize:13,fontWeight:700,
                background:docsPopupTab===tid?"var(--accent)":"var(--surface3)",
                color:docsPopupTab===tid?"#fff":"var(--text2)",
              }}>
                {tid==="photos"?"📷 Photos":"📎 Docs"}
              </button>
            ))}
          </div>
          <div style={{padding:14}}>
          {docsPopupTab==="photos"&&(<>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:10}}>
              <div style={{fontWeight:700,fontSize:14}}>
                📷 Photos {savedPhotos.length>0&&<span style={{fontSize:12,fontWeight:400,color:"var(--text3)",marginLeft:6}}>{savedPhotos.length} saved</span>}
              </div>
              <div style={{display:"flex",gap:6}}>
                <button className="btn btn-ghost btn-sm" onClick={()=>jobPhotoCamRef.current?.click()}>📷 Camera</button>
                <button className="btn btn-ghost btn-sm" onClick={()=>jobPhotoGalRef.current?.click()}>🖼️ Gallery</button>
                <button className="btn btn-ghost btn-sm" onClick={pasteJobPhoto}>📋 Paste</button>
              </div>
              <input ref={jobPhotoCamRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={handleJobPhotoFile}/>
              <input ref={jobPhotoGalRef} type="file" multiple style={{display:"none"}} onChange={handleJobPhotoFile}/>
            </div>
            {loadingPhotos?(
              <div style={{textAlign:"center",padding:"24px 0",color:"var(--text3)",fontSize:12}}>Loading photos...</div>
            ):(savedPhotos.length===0&&uploadPhotos.length===0)?(
              <div style={{textAlign:"center",padding:"24px 0",color:"var(--text3)",fontSize:13}}>
                <div style={{marginBottom:10}}>No photos yet — tap Camera, Gallery or Paste</div>
                <button className="btn btn-ghost btn-sm" onClick={()=>{setDocsPopup(false);setCarPopup(true);setEditPhotos(true);}}>📸 Add/Edit Car Photos</button>
              </div>
            ):(
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:8}}>
                {savedPhotos.map(p=>{
                  const src=p.url?.includes("thumbnail?id=")||p.url?.includes("uc?export=")?p.url:toImgUrl(p.url);
                  return (
                    <div key={p.id} style={{position:"relative",borderRadius:8,overflow:"hidden",background:"var(--surface2)",aspectRatio:"4/3",cursor:"pointer"}} onClick={()=>setViewPhoto(p)}>
                      <img src={src} alt="photo" style={{width:"100%",height:"100%",objectFit:"cover"}}
                        onError={e=>{const m=p.url?.match(/thumbnail[?]id=([^&]+)/)||p.url?.match(/[?&]id=([^&]+)/)||p.url?.match(/file\/d\/([^/?]+)/);if(m&&!e.target.src.includes("uc?export=view"))e.target.src=`https://drive.google.com/uc?export=view&id=${m[1]}`;}}/>
                      {p.ai_damage_check?.panels?.some(x=>x.damaged)&&(
                        <div style={{position:"absolute",top:3,left:3,background:"rgba(200,0,0,.75)",color:"#fff",fontSize:9,borderRadius:4,padding:"1px 4px"}}>⚠️</div>
                      )}
                      <button onClick={e=>{e.stopPropagation();deleteJobPhoto(p.id);}}
                        style={{position:"absolute",top:3,right:3,background:"rgba(0,0,0,.55)",border:"none",borderRadius:"50%",width:20,height:20,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"#fff",fontSize:10}}>✕</button>
                    </div>
                  );
                })}
                {uploadPhotos.map(p=>(
                  <div key={p.id} style={{position:"relative",borderRadius:8,overflow:"hidden",background:"var(--surface2)",aspectRatio:"4/3"}}>
                    <img src={p.dataUrl} alt="uploading" style={{width:"100%",height:"100%",objectFit:"cover"}}/>
                    <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",background:p.status==="done"?"transparent":p.status==="error"?"rgba(180,0,0,.5)":"rgba(0,0,0,.45)"}}>
                      {(p.status==="pending"||p.status==="uploading")&&<div style={{width:20,height:20,border:"2px solid rgba(255,255,255,.3)",borderTop:"2px solid #fff",borderRadius:"50%",animation:"spin .8s linear infinite"}}/>}
                      {p.status==="done"&&<div style={{position:"absolute",top:3,right:5,fontSize:14}}>✅</div>}
                      {p.status==="error"&&<div style={{fontSize:9,color:"#fff",textAlign:"center",padding:3}}>❌ {(p.error||"").slice(0,25)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>)}
          {docsPopupTab==="docs"&&(<>
            <div style={{fontWeight:700,fontSize:14,marginBottom:12}}>📎 Documents ({jobDocs.length})</div>
            <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginBottom:jobDocs.length>0?12:0}}>
              <input ref={docFileRef} type="file" accept="image/*,application/pdf" style={{display:"none"}} onChange={handleDocFile}/>
              <button className="btn btn-ghost btn-sm" onClick={()=>docFileRef.current?.click()}>📂 {docFile?docFile.name:"Choose File"}</button>
              <input className="inp" style={{flex:1,minWidth:120,height:34,fontSize:13}} value={docName} onChange={e=>setDocName(e.target.value)} placeholder="Document name"/>
              <input className="inp" style={{flex:1,minWidth:100,height:34,fontSize:13}} value={docNotes} onChange={e=>setDocNotes(e.target.value)} placeholder="Notes (optional)"/>
              <button className="btn btn-primary btn-sm" onClick={uploadJobDoc} disabled={docUploading||!docFile}>{docUploading?"⏳ Uploading...":"⬆️ Upload"}</button>
            </div>
            {docPreview&&<div style={{marginBottom:8}}><img src={docPreview} alt="preview" style={{maxHeight:100,borderRadius:6,border:"1px solid var(--border)"}}/></div>}
            {jobDocs.length>0&&(
              <div style={{display:"flex",flexDirection:"column",gap:6}}>
                {jobDocs.map(d=>{
                  const isPdf=d.file_type==="pdf"||(d.mime_type||"").includes("pdf");
                  const isEditing=editDocId===d.id;
                  return (
                    <div key={d.id} style={{padding:"7px 10px",background:"var(--surface2)",borderRadius:8}}>
                      {isEditing?(
                        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
                          <input className="inp" style={{flex:2,minWidth:120,height:30,fontSize:13}} value={editDocVal.name} onChange={e=>setEditDocVal(v=>({...v,name:e.target.value}))} placeholder="Name"/>
                          <input className="inp" style={{flex:2,minWidth:100,height:30,fontSize:13}} value={editDocVal.notes} onChange={e=>setEditDocVal(v=>({...v,notes:e.target.value}))} placeholder="Notes"/>
                          <button className="btn btn-primary btn-xs" onClick={saveDocEdit}>✅</button>
                          <button className="btn btn-ghost btn-xs" onClick={()=>setEditDocId(null)}>✕</button>
                        </div>
                      ):(
                        <div style={{display:"flex",alignItems:"center",gap:10}}>
                          <span style={{fontSize:20,flexShrink:0}}>{isPdf?"📄":"🖼️"}</span>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontWeight:600,fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{d.name}</div>
                            {d.notes&&<div style={{fontSize:11,color:"var(--text3)"}}>{d.notes}</div>}
                          </div>
                          <a href={d.file_url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-xs" style={{textDecoration:"none"}}>{isPdf?"📄 Open":"🔍 View"}</a>
                          {!isPdf&&<button className="btn btn-ghost btn-xs" onClick={()=>setViewDocImg(d.file_url)}>🖼️</button>}
                          <button className="btn btn-ghost btn-xs" onClick={()=>{setEditDocId(d.id);setEditDocVal({name:d.name||"",notes:d.notes||""});}}>✏️</button>
                          <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}} onClick={()=>{if(window.confirm("Delete this document?"))deleteJobDoc(d.id);}}>🗑</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {viewDocImg&&(
              <div onClick={()=>setViewDocImg(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.88)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
                <img src={viewDocImg} alt="doc" style={{maxWidth:"92vw",maxHeight:"90vh",borderRadius:10}}/>
              </div>
            )}
          </>)}
          </div>
        </Overlay>
      )}

      {/* ══ QUOTE/INVOICE popup ══ */}
      {quotePopup&&wsRole!=="mechanic"&&(
        <Overlay wide maxWidth={1100} onClose={()=>setQuotePopup(false)}>
          <MHead title={quotePopupQuoteOnly?"📋 Parts Quotation":"📝 Quote / Invoice"} onClose={()=>setQuotePopup(false)}
            actions={<>
              <HelpIcon topic="quotation-invoice-payment" large/>
              {onRefresh&&(
                <button className="btn btn-ghost btn-sm" disabled={quoteRefreshing}
                  onClick={async()=>{ setQuoteRefreshing(true); try{await onRefresh();}finally{setQuoteRefreshing(false);} }}
                  style={{padding:"6px 10px",minWidth:32}} title="Refresh supplier reply prices">
                  <span style={{display:"inline-block",animation:quoteRefreshing?"spin 0.8s linear infinite":"none",fontSize:15,lineHeight:1}}>🔄</span>
                </button>
              )}
            </>}/>
          {!quotePopupQuoteOnly&&<div style={{display:"flex",gap:6,padding:"8px 14px",borderBottom:"1px solid var(--border)"}}>
            {["quote","invoice"].map(tid=>(
              <button key={tid} onClick={()=>setQuotePopupTab(tid)} style={{
                flex:1,padding:"7px 4px",border:"none",borderRadius:8,cursor:"pointer",
                fontSize:13,fontWeight:700,
                background:quotePopupTab===tid?"var(--accent)":"var(--surface3)",
                color:quotePopupTab===tid?"#fff":"var(--text2)",
              }}>
                {tid==="quote"?"📋 Quote":"🧾 Invoice"}
              </button>
            ))}
          </div>}
          <div>
      {/* ── quote content ── */}
      {quotePopupTab==="quote"&&(<>
        {/* OE Search + VIN Search buttons — Parts Quotation mode only */}
        {quotePopupQuoteOnly&&(
          <div style={{marginBottom:12,display:"flex",flexDirection:"column",gap:6}}>
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>setShowOePanel(v=>!v)} style={{flex:1,padding:"10px 12px",borderRadius:10,border:"1px solid #14b8a6",background:showOePanel?"rgba(20,184,166,.15)":"var(--surface2)",color:"#0f766e",fontWeight:700,fontSize:13,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                🔎 OE / Part Number Search {showOePanel?"▲":"▼"}
              </button>
              {job.vin&&<button onClick={()=>setShowVinSearch(v=>!v)} style={{flex:1,padding:"10px 12px",borderRadius:10,border:"1px solid var(--border)",background:showVinSearch?"rgba(96,165,250,.1)":"var(--surface2)",color:"var(--blue)",fontWeight:700,fontSize:13,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                🔍 VIN Search {showVinSearch?"▲":"▼"}
              </button>}
            </div>
            {showOePanel&&(
              <div style={{padding:"12px 14px",background:"var(--surface2)",borderRadius:10,border:"1px solid #14b8a6",borderLeft:"3px solid #14b8a6"}}>
                <div style={{display:"flex",gap:6}}>
                  <div style={{flex:1,position:"relative",display:"flex",alignItems:"center"}}>
                    <input value={oeSearch} onChange={e=>setOeSearch(e.target.value)}
                      onKeyDown={e=>{ if(e.key==="Enter"&&oeSearch.trim()) window.open(`https://partsfinder.goldwagen.com/partsfinder?stext=${encodeURIComponent(oeSearch.trim())}`, "_blank"); }}
                      placeholder="Enter OE / part number…" autoFocus
                      style={{width:"100%",fontFamily:"DM Mono,monospace",fontSize:13,padding:"8px 32px 8px 12px",borderRadius:8,border:"1px solid var(--border)",background:"var(--surface)",color:"var(--text)",outline:"none",boxSizing:"border-box"}}/>
                    {oeSearch&&<button onClick={()=>setOeSearch("")} style={{position:"absolute",right:8,background:"none",border:"none",cursor:"pointer",color:"var(--text3)",fontSize:14,lineHeight:1,padding:0}}>✕</button>}
                  </div>
                  <button onClick={()=>{ if(oeSearch.trim()) window.open(`https://partsfinder.goldwagen.com/partsfinder?stext=${encodeURIComponent(oeSearch.trim())}`, "_blank"); }}
                    disabled={!oeSearch.trim()} style={{padding:"8px 14px",borderRadius:8,border:"none",background:"var(--accent)",color:"#fff",fontWeight:700,fontSize:12,cursor:oeSearch.trim()?"pointer":"default",opacity:oeSearch.trim()?1:.45}}>Goldwagen</button>
                  <button onClick={()=>{ if(oeSearch.trim()) window.open(`https://www.autodoc.co.uk/spares-search?keyword=${encodeURIComponent(oeSearch.trim())}`, "_blank"); }}
                    disabled={!oeSearch.trim()} style={{padding:"8px 14px",borderRadius:8,border:"none",background:"#e63946",color:"#fff",fontWeight:700,fontSize:12,cursor:oeSearch.trim()?"pointer":"default",opacity:oeSearch.trim()?1:.45}}>AutoDoc</button>
                </div>
              </div>
            )}
            {showVinSearch&&job.vin&&(
              <div style={{padding:"10px 12px",background:"var(--surface2)",borderRadius:10,border:"1px solid var(--border)"}}>
                <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8}}>
                  <code style={{fontFamily:"DM Mono,monospace",fontSize:12,fontWeight:700,color:"var(--text2)",flex:1}}>{job.vin}</code>
                  <button onClick={()=>navigator.clipboard.writeText(job.vin).then(()=>alert("VIN copied!"))}
                    style={{fontSize:10,padding:"2px 7px",background:"var(--surface)",border:"1px solid var(--border)",borderRadius:5,cursor:"pointer",color:"var(--text3)"}}>📋 Copy</button>
                </div>
                <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                  {vinSearchLinks.map(lk=>(
                    <a key={lk.label} href={lk.href} target="_blank" rel="noopener noreferrer"
                      onClick={lk.copyVin?()=>navigator.clipboard.writeText(job.vin):undefined}
                      style={{fontSize:10,fontWeight:600,color:lk.color,background:lk.bg,border:`1px solid ${lk.color}44`,borderRadius:99,padding:"2px 9px",textDecoration:"none",whiteSpace:"nowrap"}}>
                      {lk.icon} {lk.label}
                    </a>
                  ))}
                  <button onClick={()=>{navigator.clipboard.writeText(job.vin);window.open(`https://www.autozoneonline.co.za/t/index?q=${encodeURIComponent(job.vin)}`,"_blank");}}
                    style={{fontSize:10,fontWeight:600,color:"#dc2626",background:"rgba(220,38,38,.12)",border:"1px solid rgba(220,38,38,.3)",borderRadius:99,padding:"2px 9px",cursor:"pointer",whiteSpace:"nowrap"}}>🔴 AutoZone</button>
                  <button onClick={()=>window.open(`https://www.amayama.com/search/?q=${encodeURIComponent(job.vin)}`,"_blank")}
                    style={{fontSize:10,fontWeight:600,color:"#0ea5e9",background:"rgba(14,165,233,.12)",border:"1px solid rgba(14,165,233,.3)",borderRadius:99,padding:"2px 9px",cursor:"pointer",whiteSpace:"nowrap"}}>🔧 Amayama</button>
                  <button onClick={()=>{navigator.clipboard.writeText(job.vin);alert("VIN copied!\n\nPaste it into WolfOil's VIN field.");window.open("https://za.wolfoil.com/en-us/oil-finder","_blank");}}
                    style={{fontSize:10,fontWeight:600,color:"#ff7a2e",background:"rgba(255,122,46,.12)",border:"1px solid rgba(255,122,46,.3)",borderRadius:99,padding:"2px 9px",cursor:"pointer",whiteSpace:"nowrap"}}>🛢️ WolfOil</button>
                </div>
              </div>
            )}
          </div>
        )}
        {quotePopupQuoteOnly&&(vehVisiblePhotos.length>0||savedPhotos.length>0)&&(
          <div style={{marginBottom:12,padding:"12px 14px",background:"var(--surface2)",borderRadius:10,border:"1px solid var(--border)"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,gap:8}}>
              <div style={{fontWeight:700,fontSize:13}}>🩹 Damage marks ({quoteMarks.length})</div>
              {vehVisiblePhotos.length>0&&<button className="btn btn-ghost btn-sm" onClick={()=>setPhotoLightbox(0)}>📷 View car photos</button>}
            </div>
            {vehiclePhotos.front&&(
              <img src={toImgUrl(vehiclePhotos.front)} alt="Front of car" referrerPolicy="no-referrer"
                onClick={()=>setPhotoLightbox(0)}
                onError={e=>{e.target.style.display="none";}}
                style={{width:140,maxWidth:"100%",height:"auto",borderRadius:8,border:"1px solid var(--border)",marginBottom:8,cursor:"pointer",display:"block"}}/>
            )}
            {quoteMarks.length===0?(
              <div style={{fontSize:12,color:"var(--text3)"}}>No marks yet — open a photo above and click on it to mark damage.</div>
            ):(<>
              <div style={{display:"flex",flexDirection:"column",gap:6,maxHeight:180,overflowY:"auto"}}>
                {quoteMarks.map(m=>{
                  const added=isMarkAdded(m);
                  return (
                  <label key={m.id} style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:12,cursor:added?"default":"pointer",opacity:added?.55:1}}>
                    <input type="checkbox" checked={!added&&selectedMarkIds.has(m.id)} disabled={added} onChange={()=>toggleMarkSelected(m.id)} style={{marginTop:2}}/>
                    <span style={{flex:1}}>{m.source==="ai"&&<span style={{color:"#f59e0b"}}>🤖 </span>}{m.note}{added&&<span style={{color:"var(--green)",marginLeft:6}}>✓ added</span>}</span>
                  </label>
                  );
                })}
              </div>
              <button className="btn btn-primary btn-sm" style={{marginTop:8}} disabled={selectedMarkIds.size===0} onClick={addSelectedMarksToQuote}>➕ Add {selectedMarkIds.size||""} to quote</button>
            </>)}
          </div>
        )}
        {/* Parts & Labour */}
        {(()=>{
          const defaultMarkup = +(wsProfile?.default_markup_pct||0);
          // Once an invoice exists the line items are locked — editing/adding/removing
          // parts or labour after billing would silently desync the invoice total from
          // what's shown here. Delete the invoice (and its payment) to unlock.
          const itemsLocked = wsLocked || !!invoice;
          // Resolve a job item back to its main-inventory part (by SKU) so the TYPE
          // badge can show the real product photo instead of the generic wrench icon.
          const mainPartFor = (item) => item.type==="part" && item.part_sku
            ? parts.find(p=>p.sku && p.sku.toLowerCase()===item.part_sku.toLowerCase())
            : null;
          const commitDesc = async (item, valOverride) => {
            const v = (typeof valOverride==="string"?valOverride:editDescVal).trim();
            setEditDescId(null);
            if (!v || v === (descOverrides[item.id]??item.description)) return;
            const oldDesc = (descOverrides[item.id]??item.description??"").trim();
            const sku = (item.part_sku||"").trim();
            setDescOverrides(prev=>({...prev,[item.id]:v}));
            await api.patch("workshop_job_items","id",item.id,{description:v}).catch(()=>{});
            // Sync new description into supplier requests + existing quotes for this job
            const jobReqs = wsSupplierRequests.filter(r=>r.job_id===job.id);
            for(const req of jobReqs){
              let pl=[]; try{pl=JSON.parse(req.parts_list||"[]");}catch{}
              let ij=[]; try{ij=JSON.parse(req.items_json||"[]");}catch{}
              // Find old name in items_json using SKU if available, else oldDesc
              const ijMatch = it=>sku?(it.sku||"").trim()===sku:(it.label||it.description||"").toLowerCase().trim()===oldDesc.toLowerCase().trim();
              const oldName = (ij.find(ijMatch)||{}).label||(ij.find(ijMatch)||{}).description||oldDesc;
              const plMatch = p=>p.toLowerCase().trim()===oldName.toLowerCase().trim();
              const newPl = pl.map(p=>plMatch(p)?v:p);
              const newIj = ij.map(it=>ijMatch(it)?{...it,label:v,description:v}:it);
              if(JSON.stringify(newPl)!==JSON.stringify(pl)||JSON.stringify(newIj)!==JSON.stringify(ij)){
                await api.patch("ws_supplier_requests","id",req.id,{parts_list:JSON.stringify(newPl),items_json:JSON.stringify(newIj)}).catch(()=>{});
                req.parts_list=JSON.stringify(newPl); req.items_json=JSON.stringify(newIj);
              }
              // Update line_items in any existing quotes for this request
              for(const qt of wsSupplierQuotes.filter(q=>q.request_id===req.id)){
                let li=[]; try{li=JSON.parse(qt.line_items||"[]");}catch{}
                const newLi=li.map(l=>{
                  const m=sku?(l.sku||"").trim()===sku:(l.name||"").toLowerCase().trim()===oldName.toLowerCase().trim();
                  return m?{...l,name:v}:l;
                });
                if(JSON.stringify(newLi)!==JSON.stringify(li)){
                  await api.patch("ws_supplier_quotes","id",qt.id,{line_items:JSON.stringify(newLi)}).catch(()=>{});
                  qt.line_items=JSON.stringify(newLi);
                }
              }
            }
          };
          const commitPartType = async (item, v) => {
            setPartTypeOverrides(prev=>({...prev,[item.id]:v}));
            await api.patch("workshop_job_items","id",item.id,{part_type:v}).catch(()=>{});
          };
          const commitRemark = async (item) => {
            const v = editRemarkVal.trim();
            setEditRemarkId(null);
            setRemarkOverrides(prev=>({...prev,[item.id]:v}));
            await api.patch("workshop_job_items","id",item.id,{remark:v}).catch(()=>{});
          };
          const commitPrice = async (item) => {
            const newPrice = +editPriceVal;
            if (!isNaN(newPrice) && newPrice !== +item.unit_price) {
              const costP = +(item.cost_price||0);
              const newMarkup = costP > 0 ? +((newPrice/costP - 1)*100).toFixed(1) : +(item.markup_pct||0);
              await onSaveItem({...item, unit_price: newPrice, markup_pct: newMarkup, total: newPrice * (+item.qty||1)});
            }
            setEditPriceId(null);
          };
          const commitMarkup = async (item) => {
            const markup = +editMarkupVal;
            if (!isNaN(markup) && markup !== +(item.markup_pct||0)) {
              const costP = +(item.cost_price||0);
              const newPrice = costP > 0 ? +(costP * (1 + markup/100)).toFixed(2) : +(item.unit_price||0);
              await onSaveItem({...item, markup_pct: markup, unit_price: newPrice, total: newPrice * (+item.qty||1)});
            }
            setEditMarkupId(null);
          };
          const commitQty = async (item) => {
            const newQty = Math.max(1, Math.round(+editQtyVal||1));
            if (newQty !== +item.qty) {
              await onSaveItem({...item, qty: newQty, total: (+item.unit_price||0) * newQty});
            }
            setEditQtyId(null);
          };
          // Phone: tapping a line's name / qty / price / markup opens one enlarged pop-up instead of tiny inline fields.
          const openBigEdit = (item) => {
            if (itemsLocked) return;
            setBigEdit({
              id: item.id, type: item.type,
              desc: descOverrides[item.id]??item.description??"",
              qty: String(item.qty||1),
              price: String(item.unit_price||0),
              markup: String(item.markup_pct||0),
              remark: remarkOverrides[item.id]??item.remark??"",
              costs: getSupCosts(item.description), // supplier / spare-shop prices that came back for this line
              selIdx: null,                          // which supplier price is picked (null = none)
              defMarkup: defaultMarkup,
            });
          };
          const saveBigEdit = async () => {
            const be = bigEdit;
            const item = items.find(i=>i.id===be?.id);
            setBigEdit(null);
            if (!item) return;
            const newDesc = be.desc.trim();
            const descChanged = !!newDesc && newDesc !== (descOverrides[item.id]??item.description??"").trim();
            const qty = Math.max(1, Math.round(+be.qty||1));
            const sel = be.selIdx!=null ? be.costs?.[be.selIdx] : null;
            const costP = +(item.cost_price||0);
            let price = +be.price;
            let markup = +be.markup;
            let costField = {};
            if (sel) {
              markup = +be.markup||0;
              price = +(sel.price*(1+markup/100)).toFixed(2);
              costField = {cost_price: sel.price};
            } else {
              if (isNaN(price)) price = +item.unit_price||0;
              if (price !== +item.unit_price) markup = costP > 0 ? +((price/costP - 1)*100).toFixed(1) : +(item.markup_pct||0);
              else if (!isNaN(markup) && markup !== +(item.markup_pct||0)) price = costP > 0 ? +(costP*(1+markup/100)).toFixed(2) : +(item.unit_price||0);
              else markup = +(item.markup_pct||0);
            }
            // One save for numbers + description (onSaveItem writes the whole row, so a separate
            // description patch made first would be overwritten by the old text).
            if (sel || qty !== +item.qty || price !== +item.unit_price || markup !== +(item.markup_pct||0)) {
              await onSaveItem({...item, ...costField, ...(descChanged?{description:newDesc}:{}), qty, unit_price: price, markup_pct: markup, total: price*qty});
            }
            // Description change also syncs supplier requests/quotes for this job (and sets the local override)
            if (descChanged) await commitDesc(item, newDesc);
            const rv = be.remark.trim();
            if (rv !== (remarkOverrides[item.id]??item.remark??"").trim()) {
              setRemarkOverrides(prev=>({...prev,[item.id]:rv}));
              await api.patch("workshop_job_items","id",item.id,{remark:rv}).catch(()=>{});
            }
          };

          // Build supplier cost lookup: description (lowercase) → [{name, price}]
          const jobSupQts = wsSupplierQuotes.filter(q=>q.job_id===job.id);
          const supCostMap = {};
          jobSupQts.forEach(sq=>{
            const lines = (() => { try { return JSON.parse(sq.line_items||"[]"); } catch { return []; } })();
            lines.forEach(l=>{
              const key = (l.name||"").toLowerCase().trim();
              if (!supCostMap[key]) supCostMap[key] = [];
              const displayPrice = +(l.vat_incl_price||l.price)||0;
              if (displayPrice > 0) supCostMap[key].push({name: sq.supplier_name||"Supplier", price: displayPrice, reqId: sq.request_id, quoteId: sq.id});
            });
          });
          // Also include prices from digital supplier replies
          sqReplies.forEach(rep=>{
            const req = wsSupplierRequests.find(r=>r.id===rep.request_id);
            const supName = req?.supplier_name||"Supplier";
            const replyItems = (() => { try { return JSON.parse(rep.items||"[]"); } catch { return []; } })();
            replyItems.forEach(ri=>{
              if(ri.condition==="no_stock") return;
              const key=(ri.description||"").toLowerCase().trim();
              if(!supCostMap[key]) supCostMap[key]=[];
              const price=+ri.price||0;
              if(price>0) supCostMap[key].push({name:supName,price});
            });
          });
          // Add spare shop reply prices to cost map
          // safeJ handles both jsonb (already-parsed array) and text columns
          const safeJ=(v)=>{if(Array.isArray(v))return v;if(v&&typeof v==="object")return[v];try{return JSON.parse(v||"[]");}catch{return[];};};
          localShopRequests.forEach(req=>{
            const replyItems=safeJ(req.reply_items);
            // Also load original requested items so we can match by index (the spare shop
            // may have changed ri.description when linking an inventory part, so we fall
            // back to the original job-item description stored in req.items).
            const reqOrigItems=safeJ(req.items);
            replyItems.forEach((ri,idx)=>{
              if(!ri.available||!(+ri.price>0)) return;
              // Prefer original job-item description (positional match) so the key always
              // lines up with item.description in the parts list, even when the spare shop
              // linked a differently-named inventory part.
              const origDesc=reqOrigItems[idx]?.description||"";
              const key=(origDesc||ri.description||"").toLowerCase().trim();
              if(!key) return;
              if(!supCostMap[key]) supCostMap[key]=[];
              // Look up linked inventory part — try by ID first, then by SKU/OE number
              const skuHint=(ri.sku||reqOrigItems[idx]?.sku||"").toLowerCase().trim();
              const linkedById=ri.part_id?parts.find(p=>String(p.id)===String(ri.part_id)):null;
              const linkedBySku=!linkedById&&skuHint?parts.find(p=>(p.sku||"").toLowerCase()===skuHint||(p.oe_number||"").toLowerCase()===skuHint):null;
              const linkedPart=linkedById||linkedBySku;
              const linkedPhotos=safeJ(linkedPart?.photos);
              const resolvedPhoto=linkedPhotos[0]||linkedPart?.image_url||linkedPart?.photo_url||ri.part_photo||"";
              const resolvedSku=linkedPart?.sku||linkedPart?.oe_number||ri.sku||"";
              supCostMap[key].push({name:"Spare Shop",price:+ri.price,isShop:true,part_id:ri.part_id,sku:resolvedSku,part_photo:resolvedPhoto,part_name:ri.part_name||linkedPart?.name||ri.description,notes:ri.notes||"",req_id:req.id,reply_idx:idx});
            });
          });
          const getSupCosts = (desc) => supCostMap[(desc||"").toLowerCase().trim()] || [];
          // Suppliers who answered "No stock" on a Return Quote row (recorded, no price) — shown as a grey note, never as a price chip
          const noStockMap = {};
          jobSupQts.forEach(sq=>{
            let lines=[]; try{ lines=JSON.parse(sq.line_items||"[]"); }catch{}
            lines.forEach(l=>{ if(l.available==="No stock"){ const k=(l.name||"").toLowerCase().trim(); (noStockMap[k]=noStockMap[k]||[]).push(sq.supplier_name||"Supplier"); } });
          });
          const getNoStock = (desc) => noStockMap[(desc||"").toLowerCase().trim()] || [];

          // Cheapest first (the chip list and the "Choose Supplier Price" popup share this order)
          Object.values(supCostMap).forEach(arr=>arr.sort((a,b)=>a.price-b.price));

          // Suppliers asked about a part who haven't replied yet — newest unanswered inquiry per supplier,
          // skipped when that supplier already answered another inquiry on this job covering the part.
          const supKeyOf = r => r.supplier_id?`id:${r.supplier_id}`:`n:${(r.supplier_name||r.supplier_phone||"").toLowerCase().trim()}`;
          const askedOf  = r => { try{ return JSON.parse(r.parts_list||"[]").map(p=>(p||"").toLowerCase().trim()); }catch{ return []; } };
          const answeredIds = new Set([...jobSupQts.map(q=>q.request_id),...sqReplies.map(rep=>rep.request_id)]);
          const jobReqsAll = wsSupplierRequests.filter(r=>r.job_id===job.id);
          const answeredParts = {};   // supplier key -> Set(part)
          jobReqsAll.filter(r=>answeredIds.has(r.id)).forEach(r=>{ const s=(answeredParts[supKeyOf(r)]=answeredParts[supKeyOf(r)]||new Set()); askedOf(r).forEach(p=>s.add(p)); });
          const newestPend = new Map();
          jobReqsAll.filter(r=>!answeredIds.has(r.id)).forEach(r=>{
            const k=supKeyOf(r), t=new Date(r.sent_at||r.created_at||0).getTime(), cur=newestPend.get(k);
            if(!cur||t>cur.t) newestPend.set(k,{r,t});
          });
          const pendingMap = {};
          newestPend.forEach(({r},k)=>{
            askedOf(r).forEach(p=>{ if(!p||answeredParts[k]?.has(p)) return; (pendingMap[p]=pendingMap[p]||[]).push(r); });
          });
          const getPending = (desc) => pendingMap[(desc||"").toLowerCase().trim()] || [];
          const waitText = (r) => {
            const h=Math.max(0,Math.floor((Date.now()-new Date(r.sent_at||r.created_at||Date.now()).getTime())/36e5));
            return h>=48?`${Math.floor(h/24)} days`:`${h} h`;
          };
          const reqPhone = (r) => r.supplier_phone||wsSuppliers.find(s=>String(s.id)===String(r.supplier_id))?.phone||"";
          const reqUrl   = (r) => r.token?`${window.location.origin}?ws_supreq=${r.token}`:"";
          const openResend = (item,r) => {
            setResendPopup({item,req:r});
            setResendDel(false);
            setResendMsg(`Hi ${r.supplier_name||""}, a gentle reminder about the parts quote I sent you ${waitText(r)} ago for ${job.vehicle_reg||"our job"}. Could you please reply with your prices today?${reqUrl(r)?`\n${reqUrl(r)}`:""}\nThank you!`);
          };
          const renderPending = (item) => {
            const pend=getPending(item.description);
            if(!pend.length) return null;
            return (
              <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
                {pend.map(r=>(
                  <span key={r.id} onClick={()=>openResend(item,r)} title="No reply yet — click to resend"
                    style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,fontSize:11,fontWeight:600,cursor:"pointer",borderRadius:4,padding:"2px 8px",minWidth:180,color:"var(--text3)",background:"var(--surface2)",border:"1px dashed var(--text3)"}}>
                    <span>⏳ {r.supplier_name||r.supplier_phone||"Supplier"}</span>
                    <span style={{flexShrink:0,fontSize:10}}>waiting {waitText(r)} · 🔔</span>
                  </span>
                ))}
              </div>
            );
          };

          // ── Order from spare shop (Option A + B) ────────────────────
          const orderFromSpareShop = async (item, sc, markupPct) => {
            const mu = +markupPct||0;
            const sellP = +(sc.price*(1+mu/100)).toFixed(2);
            // A) Apply price to job item
            await onSaveItem({...item, cost_price:sc.price, markup_pct:mu, unit_price:sellP, total:sellP*(+item.qty||1)});
            // B) Create Purchase Order for the spare shop
            if(onSaveWsPurchaseOrder){
              const shopName = wsProfile?.linked_branch_name||wsProfile?.spare_shop_name||"Spare Shop";
              try{
                await onSaveWsPurchaseOrder(
                  {supplier_id:null, supplier_name:shopName, job_id:job.id, status:"draft",
                   supplier_quote_ref:sc.req_id||null,
                   notes:"Auto-created from spare shop reply"},
                  [{description:item.description, sku:item.part_sku||sc.part_name||"",
                    supplier_part_no:"", qty:+item.qty||1, unit_price:sc.price, condition:"in_stock"}]
                );
              }catch(e){console.warn("PO create failed",e);}
            }
            // A) Mark request as ordered in DB
            if(sc.req_id){
              await api.patch("ws_shop_requests","id",sc.req_id,{status:"ordered"}).catch(()=>{});
              await refreshLocalShopRequests();
            }
            // A) WhatsApp to spare shop
            const shopPhone=(wsProfile?.spare_shop_wa||wsProfile?.spare_shop_phone||settings?.spare_shop_wa||"").replace(/\D/g,"");
            const jobCar=[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ");
            const shopSku=sc.sku||"";
            const wsSku=item.part_sku||"";
            const skuLine=shopSku?` [SKU: ${shopSku}]`:wsSku?` (${wsSku})`:"";
            const msg=`🔧 *Order — ${wsProfile?.name||"Workshop"}*\n\n🚗 ${jobCar||job.complaint||""}\nJob: ${job.id}\n\n*Ordering:*\n• ${item.description}${skuLine} ×${+item.qty||1} @ ${fmtAmt(sc.price)}\n\nPlease confirm and advise delivery time.`;
            window.open(waLink(shopPhone,msg),"_blank");
            setPricePopup(null);
          };
          // ────────────────────────────────────────────────────────────

          return (<>
        {/* ── Resend inquiry popup (supplier hasn't replied) ── */}
        {resendPopup&&(()=>{
          const {item,req}=resendPopup;
          const phone=reqPhone(req);
          const asked=(()=>{ try{ return JSON.parse(req.parts_list||"[]"); }catch{ return []; } })();
          const received=getSupCosts(item.description);
          const isThis=p=>(p||"").toLowerCase().trim()===(item.description||"").toLowerCase().trim();
          return (
            <div style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.55)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
              onClick={()=>setResendPopup(null)}>
              <div style={{background:"var(--surface)",borderRadius:16,width:"100%",maxWidth:460,maxHeight:"92vh",overflowY:"auto",padding:20,boxShadow:"0 8px 40px rgba(0,0,0,.4)"}} onClick={e=>e.stopPropagation()}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                  <div>
                    <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em"}}>Resend inquiry</div>
                    <div style={{fontWeight:700,fontSize:15,marginTop:2}}>📲 {req.supplier_name||phone||"Supplier"}</div>
                    <div style={{fontSize:11,color:"var(--text3)"}}>Sent {fmtDT(req.sent_at||req.created_at)} · no reply for {waitText(req)}</div>
                  </div>
                  <button onClick={()=>setResendPopup(null)} style={{background:"none",border:"none",fontSize:18,cursor:"pointer",color:"var(--text3)",padding:4}}>✕</button>
                </div>

                <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:4}}>Asked for</div>
                <div style={{fontSize:12,color:"var(--text2)",lineHeight:1.5,marginBottom:12}}>
                  {asked.map((p,i)=><span key={i} style={{fontWeight:isThis(p)?800:400,color:isThis(p)?"var(--text)":"inherit"}}>{i>0?" · ":""}{p}</span>)}
                </div>

                <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:4}}>Prices already received for “{item.description}”</div>
                {received.length===0
                  ? <div style={{fontSize:12,color:"var(--text3)",marginBottom:12}}>None yet.</div>
                  : <div style={{display:"flex",flexDirection:"column",gap:4,marginBottom:12}}>
                      {received.map((sc,i)=>(
                        <div key={i} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:12,padding:"4px 8px",borderRadius:6,background:"rgba(251,191,36,.12)",border:"1px solid rgba(251,191,36,.4)"}}>
                          <span>{sc.isShop?"🏪":"💰"} {sc.name}</span>
                          <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:800,color:"#1d4ed8"}}>{i===0&&received.length>1?"⭐ ":""}{fmtAmt(sc.price)}</span>
                        </div>
                      ))}
                    </div>}

                <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginBottom:4}}>Message (edit before sending)</div>
                <textarea className="inp" value={resendMsg} onChange={e=>setResendMsg(e.target.value)}
                  style={{width:"100%",minHeight:130,fontSize:13,resize:"vertical",marginBottom:10}}/>
                {!phone&&<div style={{fontSize:11,color:"var(--text3)",marginBottom:8}}>No WhatsApp number saved for this supplier — copy the message and send it in their group/chat.</div>}
                <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  <button className="btn btn-ghost" style={{flex:1,minWidth:90}} onClick={()=>setResendPopup(null)}>Cancel</button>
                  <button className="btn btn-ghost" style={{flex:1,minWidth:110}} onClick={()=>{ navigator.clipboard.writeText(resendMsg).then(()=>alert("Message copied")).catch(()=>alert(resendMsg)); }}>📋 Copy message</button>
                  {phone&&<a href={waLink(phone,resendMsg)} target="_blank" rel="noreferrer" onClick={()=>setResendPopup(null)}
                    style={{flex:2,minWidth:140,textAlign:"center",textDecoration:"none",fontWeight:700,fontSize:14,color:"#fff",background:"#25D366",borderRadius:8,padding:"9px 12px"}}>🔔 Send via WhatsApp</a>}
                </div>
                {onDeleteWsSupplierRequest&&wsRole!=="mechanic"&&!wsLocked&&(
                  <div style={{marginTop:16,paddingTop:12,borderTop:"1px solid var(--border)"}}>
                    {!resendDel?(
                      <button type="button" className="btn btn-ghost btn-sm" style={{color:"var(--red)",width:"100%"}} onClick={()=>setResendDel(true)}>🗑️ Delete this inquiry</button>
                    ):(
                      <div style={{border:"1px solid var(--red)",borderRadius:10,padding:"10px 12px",background:"rgba(248,113,113,.08)"}}>
                        <div style={{fontSize:12,fontWeight:700,color:"var(--red)",marginBottom:4}}>Delete the inquiry to {req.supplier_name||"this supplier"}?</div>
                        <div style={{fontSize:11,color:"var(--text3)",marginBottom:8}}>It covers all {asked.length} part{asked.length!==1?"s":""} listed above, not just this one. The supplier's link stops working. This cannot be undone.</div>
                        <div style={{display:"flex",gap:8}}>
                          <button type="button" className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>setResendDel(false)}>Keep it</button>
                          <button type="button" className="btn btn-sm" style={{flex:1,background:"var(--red)",color:"#fff",border:"none",fontWeight:700}}
                            onClick={async()=>{ try{ await onDeleteWsSupplierRequest(req.id); setResendPopup(null); }catch(e){ alert("Delete failed: "+e.message); } }}>Yes, delete</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ── Supplier price popup ── */}
        {pricePopup&&(
          <div style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.55)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
            onClick={()=>setPricePopup(null)}>
            <div style={{background:"var(--surface)",borderRadius:16,width:"100%",maxWidth:420,padding:20,boxShadow:"0 8px 40px rgba(0,0,0,.4)"}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
                <div>
                  <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em"}}>Choose Supplier Price</div>
                  <div style={{fontWeight:700,fontSize:15,marginTop:2}}>{pricePopup.item.description}</div>
                </div>
                <button onClick={()=>setPricePopup(null)} style={{background:"none",border:"none",fontSize:18,cursor:"pointer",color:"var(--text3)",padding:4}}>✕</button>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
                {pricePopup.costs.map((sc,i)=>{
                  const markup=+pricePopup.markup||0;
                  const sellP=+(sc.price*(1+markup/100)).toFixed(2);
                  const isSel=pricePopup.selIdx===i;
                  return (
                    <div key={i} onClick={()=>setPricePopup(p=>({...p,selIdx:i}))}
                      style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",borderRadius:10,cursor:"pointer",
                        border:`2px solid ${isSel?"#f59e0b":"var(--border)"}`,
                        background:isSel?"rgba(251,191,36,.1)":"var(--surface2)"}}>
                      <div style={{flex:1}}>
                        <div style={{fontSize:11,color:"var(--text3)",fontWeight:600}}>{sc.name}</div>
                        {(()=>{ const rq=sc.reqId?wsSupplierRequests.find(r=>r.id===sc.reqId):null; return rq?(
                          <div style={{fontSize:10,color:"var(--text3)"}}>Inquiry sent {fmtDT(rq.sent_at||rq.created_at)}</div>
                        ):null; })()}
                        <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:18,color:"#f59e0b"}}>
                          {fmtAmt(sc.price)}<span style={{fontSize:11,color:"var(--text3)",marginLeft:4}}>cost</span>
                        </div>
                        {sc.reqId&&wsRole!=="mechanic"&&!wsLocked&&(
                          <button type="button" className="btn btn-ghost btn-xs" style={{marginTop:4,fontSize:10}}
                            title="Open this supplier's reply to correct the price"
                            onClick={e=>{
                              e.stopPropagation();
                              const rq=wsSupplierRequests.find(r=>r.id===sc.reqId);
                              if(!rq) return;
                              setPricePopup(null);
                              setReturnQuoteTarget({request:rq,existingQuote:wsSupplierQuotes.find(q=>q.id===sc.quoteId)||null});
                              setReturnQuoteOpen(true);
                            }}>✏️ Edit this reply</button>
                        )}
                      </div>
                      <div style={{textAlign:"right"}}>
                        <div style={{fontSize:11,color:"var(--text3)",fontWeight:600}}>+{markup}% = sell</div>
                        <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:18,color:"var(--accent)"}}>{fmtAmt(sellP)}</div>
                      </div>
                      {isSel&&<span style={{color:"#f59e0b",fontSize:16}}>✓</span>}
                    </div>
                  );
                })}
              </div>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16,padding:"10px 12px",background:"var(--surface2)",borderRadius:10,border:"1px solid var(--border)"}}>
                <span style={{fontSize:12,color:"var(--text3)",fontWeight:600,flex:1}}>Markup %</span>
                <input type="number" min="0" step="0.1"
                  value={pricePopup.markup}
                  onChange={e=>setPricePopup(p=>({...p,markup:e.target.value}))}
                  style={{width:80,textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontSize:16,fontWeight:700,padding:"4px 8px",borderRadius:8,border:"1px solid #f59e0b",background:"var(--surface)",color:"#f59e0b"}}/>
                <span style={{fontSize:12,color:"#f59e0b",fontWeight:700}}>%</span>
              </div>
              {(()=>{
                const sc=pricePopup.selIdx!==null?pricePopup.costs[pricePopup.selIdx]:null;
                const disabled=!sc;
                const isShopSel=!!sc?.isShop;
                return (
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {isShopSel&&(
                      <button disabled={disabled}
                        onClick={()=>orderFromSpareShop(pricePopup.item,sc,pricePopup.markup)}
                        style={{width:"100%",padding:"11px",borderRadius:10,border:"none",
                          cursor:disabled?"not-allowed":"pointer",
                          background:disabled?"var(--border)":"#16a34a",
                          color:disabled?"var(--text3)":"#000",
                          fontWeight:700,fontSize:15,fontFamily:"Rajdhani,sans-serif"}}>
                        🏪 Order from Spare Shop
                      </button>
                    )}
                    <button disabled={disabled}
                      onClick={async()=>{
                        const markup=+pricePopup.markup||0;
                        const sellP=+(sc.price*(1+markup/100)).toFixed(2);
                        const lockPick=["highest","lowest"].includes(wsProfile?.quote_price_rule);
                        await onSaveItem({...pricePopup.item,cost_price:sc.price,markup_pct:markup,unit_price:sellP,total:sellP*(+pricePopup.item.qty||1),...(lockPick?{price_locked:true}:{})});
                        setPricePopup(null);
                      }}
                      style={{width:"100%",padding:"10px",borderRadius:10,border:`1px solid ${isShopSel?"rgba(22,163,74,.4)":"transparent"}`,
                        cursor:disabled?"not-allowed":"pointer",
                        background:disabled?"var(--border)":isShopSel?"rgba(22,163,74,.1)":"#f59e0b",
                        color:disabled?"var(--text3)":isShopSel?"#16a34a":"#000",
                        fontWeight:700,fontSize:isShopSel?13:15,fontFamily:"Rajdhani,sans-serif"}}>
                      {isShopSel?"Apply Price Only (no order)":"Apply to Quote"}
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
        {/* ── Spare shop part-info popup ── */}
        {wsShopPartView&&(
          <div style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.6)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
            onClick={()=>setWsShopPartView(null)}>
            <div style={{background:"var(--surface)",borderRadius:16,width:"100%",maxWidth:420,padding:20,boxShadow:"0 8px 40px rgba(0,0,0,.4)"}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"flex-start",gap:10,marginBottom:14}}>
                <div style={{flex:1,paddingTop:2}}>
                  <div style={{fontSize:11,color:"#34d399",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em"}}>🏪 Spare Shop Part</div>
                </div>
                {wsShopPartView.part_photo&&(
                  <div onClick={e=>e.stopPropagation()} style={{width:90,height:90,borderRadius:10,overflow:"hidden",border:"1px solid var(--border)",cursor:"pointer",flexShrink:0,background:"var(--surface2)"}}>
                    <DriveImg url={wsShopPartView.part_photo} alt="" eager
                      style={{width:"100%",height:"100%",objectFit:"contain"}}
                      onClick={()=>setWsShopPartPhotoLightbox(wsShopPartView.part_photos?.length?wsShopPartView.part_photos:[wsShopPartView.part_photo])}/>
                  </div>
                )}
                <button onClick={()=>setWsShopPartView(null)} style={{background:"none",border:"none",fontSize:18,cursor:"pointer",color:"var(--text3)",padding:4,flexShrink:0}}>✕</button>
              </div>
              <div style={{fontWeight:700,fontSize:16,marginBottom:4}}>{wsShopPartView.part_name}</div>
              {wsShopPartView.sku&&(
                <div style={{marginBottom:8}}>
                  <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.2)",borderRadius:5,padding:"2px 8px"}}>
                    # {wsShopPartView.sku}
                  </code>
                </div>
              )}
              {wsShopPartView.notes&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>{wsShopPartView.notes}</div>}
              <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:"rgba(52,211,153,.1)",borderRadius:10,border:"1px solid rgba(52,211,153,.25)",marginBottom:12}}>
                <span style={{fontSize:12,color:"var(--text3)",flex:1}}>Spare Shop Price</span>
                <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:800,fontSize:22,color:"#34d399"}}>{fmtAmt(wsShopPartView.price)}</span>
              </div>
              {wsShopPartView.currentItem&&(()=>{
                const markup=defaultMarkup||0;
                const sellP=+(wsShopPartView.price*(1+markup/100)).toFixed(2);
                return (
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    <button onClick={()=>orderFromSpareShop(wsShopPartView.currentItem,wsShopPartView,markup)}
                      style={{width:"100%",padding:"11px",borderRadius:10,border:"none",background:"#16a34a",color:"#000",fontWeight:700,fontSize:15,fontFamily:"Rajdhani,sans-serif",cursor:"pointer"}}>
                      🏪 Order from Spare Shop
                    </button>
                    <button onClick={async()=>{
                      await onSaveItem({...wsShopPartView.currentItem,cost_price:wsShopPartView.price,markup_pct:markup,unit_price:sellP,total:sellP*(+wsShopPartView.currentItem.qty||1)});
                      setWsShopPartView(null);
                    }} style={{width:"100%",padding:"10px",borderRadius:10,border:"1px solid rgba(22,163,74,.4)",background:"rgba(22,163,74,.1)",color:"#16a34a",fontWeight:700,fontSize:13,fontFamily:"Rajdhani,sans-serif",cursor:"pointer"}}>
                      Apply Price Only (+{markup}% = {fmtAmt(sellP)})
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
        {wsShopPartPhotoLightbox && (
          <ImgLightbox urls={wsShopPartPhotoLightbox} onClose={()=>setWsShopPartPhotoLightbox(null)}/>
        )}
        {/* ── Billing flow stepper ── */}
        {(()=>{
          const steps=[
            {key:"quote",   label:"📝 Quote",   done:!!quote,   active:!!quote&&!invoice,   onClick:()=>{}},
            {key:"invoice", label:"🧾 Invoice",  done:invoice?.status==="paid"||invoice?.status==="partial", active:!!invoice&&invoice?.status!=="paid", onClick:()=>invoice&&setJobTab("invoice")},
            {key:"paid",    label:"💳 Paid",     done:invoice?.status==="paid",    active:invoice?.status==="paid",    onClick:()=>invoice&&setJobTab("invoice")},
          ];
          return (
            <div style={{display:"flex",alignItems:"center",marginBottom:12,background:"var(--surface2)",borderRadius:10,border:"1px solid var(--border)",overflow:"hidden"}}>
              {steps.map((s,i)=>(
                <div key={s.key} style={{display:"contents"}}>
                  <button onClick={s.onClick} style={{
                    flex:1,padding:"8px 4px",border:"none",cursor:s.onClick&&(s.done||s.active)?"pointer":"default",
                    background:s.active?"var(--accent)":s.done?"rgba(52,211,153,.12)":"transparent",
                    color:s.active?"#fff":s.done?"#10b981":"var(--text3)",
                    fontWeight:s.active||s.done?700:400,fontSize:12,textAlign:"center",
                    display:"flex",alignItems:"center",justifyContent:"center",gap:4,
                    borderRight:i<2?"1px solid var(--border)":"none",
                  }}>
                    {s.label}
                    {s.done&&!s.active&&<span style={{fontSize:10,background:"rgba(16,185,129,.25)",color:"#10b981",borderRadius:99,padding:"0 5px",lineHeight:1.6}}>✓</span>}
                  </button>
                  {i<2&&<div style={{fontSize:11,color:"var(--text3)",flexShrink:0}}>→</div>}
                </div>
              ))}
            </div>
          );
        })()}
        {/* Phone: enlarged edit pop-up for one quote line (bottom sheet) */}
        {bigEdit&&isMobile&&(()=>{
          const be=bigEdit;
          const isLab=be.type==="labour";
          const setBe=(patch)=>setBigEdit(prev=>({...prev,...patch}));
          const qtyN=Math.max(1,Math.round(+be.qty||1));
          const priceN=isNaN(+be.price)?0:+be.price;
          const cur=fmtAmt(0).replace(/[0-9.,\s]/g,"")||"R";
          const headBg=isLab?"linear-gradient(135deg,#065f46,#10b981)":"linear-gradient(135deg,#1e3a5f,#2563eb)";
          const lbl={display:"block",fontSize:11,fontWeight:800,letterSpacing:".09em",textTransform:"uppercase",color:"var(--text3)",marginBottom:7};
          const field={width:"100%",fontSize:20,fontWeight:700,padding:"14px 16px",borderRadius:14,border:"1.5px solid var(--border2)",background:"var(--surface2)",color:"var(--text)",fontFamily:"inherit"};
          const round={width:52,height:52,borderRadius:"50%",border:"none",fontSize:28,fontWeight:700,lineHeight:1,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,padding:0};
          return (
            <div className="overlay" onClick={()=>setBigEdit(null)} style={{zIndex:300}}>
              <div onClick={e=>e.stopPropagation()} style={{background:"var(--surface)",width:"100%",maxWidth:520,maxHeight:"94vh",overflowY:"auto",borderRadius:"26px 26px 0 0",boxShadow:"0 -12px 40px rgba(0,0,0,.35)",animation:"slideUp .2s ease"}}>
                <div style={{background:headBg,padding:"10px 20px 20px",borderRadius:"26px 26px 0 0",color:"#fff"}}>
                  <div style={{width:44,height:5,borderRadius:99,background:"rgba(255,255,255,.45)",margin:"0 auto 14px"}}/>
                  <div style={{display:"flex",alignItems:"center",gap:14}}>
                    <div style={{width:48,height:48,borderRadius:14,background:"rgba(255,255,255,.2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,flexShrink:0}}>{isLab?"👷":"🔩"}</div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:11,fontWeight:800,letterSpacing:".12em",textTransform:"uppercase",opacity:.75}}>{isLab?"Edit labour":"Edit part"}</div>
                      <div style={{fontSize:18,fontWeight:800,lineHeight:1.25,marginTop:2,overflow:"hidden",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical"}}>{be.desc||"—"}</div>
                    </div>
                    <button onClick={()=>setBigEdit(null)} aria-label="Close" style={{width:38,height:38,borderRadius:"50%",border:"none",background:"rgba(255,255,255,.22)",color:"#fff",fontSize:18,fontWeight:700,cursor:"pointer",flexShrink:0}}>✕</button>
                  </div>
                </div>

                <div style={{padding:"20px 20px 24px",display:"flex",flexDirection:"column",gap:18}}>
                  <div>
                    <span style={lbl}>Description</span>
                    <textarea rows={2} value={be.desc} onChange={e=>setBe({desc:e.target.value})} style={{...field,fontSize:17,fontWeight:600,minHeight:68,resize:"vertical"}}/>
                  </div>

                  <div>
                    <span style={lbl}>Quantity</span>
                    <div style={{display:"inline-flex",alignItems:"center",gap:6,padding:6,borderRadius:99,background:"var(--surface2)",border:"1.5px solid var(--border2)"}}>
                      <button onClick={()=>setBe({qty:String(Math.max(1,qtyN-1))})} aria-label="Less" style={{...round,background:"var(--surface)",color:"var(--text)",boxShadow:"0 2px 8px rgba(0,0,0,.18)"}}>−</button>
                      <input type="number" inputMode="numeric" min="1" step="1" value={be.qty} onChange={e=>setBe({qty:e.target.value})}
                        style={{width:84,textAlign:"center",fontSize:28,fontWeight:800,border:"none",background:"transparent",color:"var(--text)",fontFamily:"Rajdhani,sans-serif",outline:"none"}}/>
                      <button onClick={()=>setBe({qty:String(qtyN+1)})} aria-label="More" style={{...round,background:"linear-gradient(135deg,#ff7a2e,#ff9a5c)",color:"#fff",boxShadow:"0 4px 12px rgba(255,122,46,.45)"}}>+</button>
                    </div>
                  </div>

                  {be.costs?.length>0&&(
                    <div>
                      <span style={lbl}>Supplier prices</span>
                      <div style={{display:"flex",flexDirection:"column",gap:8}}>
                        {be.costs.map((sc,i)=>{
                          const mk=+be.markup>0?+be.markup:(+be.defMarkup||0);
                          const sellP=+(sc.price*(1+mk/100)).toFixed(2);
                          const isSel=be.selIdx===i;
                          return (
                            <div key={i} onClick={()=>setBe({selIdx:i,markup:String(mk),price:String(sellP)})}
                              style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",borderRadius:14,cursor:"pointer",
                                border:`2px solid ${isSel?"#f59e0b":"var(--border2)"}`,background:isSel?"rgba(251,191,36,.14)":"var(--surface2)"}}>
                              <div style={{flex:1,minWidth:0}}>
                                <div style={{fontSize:12,color:"var(--text3)",fontWeight:700,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{sc.isShop?"🏪 ":"💰 "}{sc.name}</div>
                                <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:800,fontSize:20,color:"#d97706"}}>{fmtAmt(sc.price)}<span style={{fontSize:11,color:"var(--text3)",marginLeft:5,fontFamily:"inherit"}}>cost</span></div>
                              </div>
                              <div style={{textAlign:"right"}}>
                                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700}}>+{mk}% = sell</div>
                                <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:800,fontSize:20,color:"var(--accent)"}}>{fmtAmt(sellP)}</div>
                              </div>
                              <span style={{width:22,color:"#d97706",fontSize:18,fontWeight:800,textAlign:"center"}}>{isSel?"✓":""}</span>
                            </div>
                          );
                        })}
                      </div>
                      {be.selIdx!=null&&be.costs[be.selIdx]?.isShop&&(
                        <button onClick={()=>{const it=items.find(x=>x.id===be.id); if(it){orderFromSpareShop(it,be.costs[be.selIdx],be.markup); setBigEdit(null);}}}
                          style={{width:"100%",marginTop:8,height:48,borderRadius:14,border:"none",background:"#16a34a",color:"#fff",fontSize:15,fontWeight:800,cursor:"pointer",fontFamily:"inherit"}}>
                          🏪 Order from Spare Shop
                        </button>
                      )}
                      <div style={{fontSize:11,color:"var(--text3)",marginTop:6}}>Tap a price to use it: sell price = cost + markup. Save changes to apply.</div>
                    </div>
                  )}

                  <div style={{display:"flex",gap:12}}>
                    <div style={{flex:1.3,minWidth:0}}>
                      <span style={lbl}>Unit price</span>
                      <div style={{position:"relative"}}>
                        <span style={{position:"absolute",left:16,top:"50%",transform:"translateY(-50%)",fontSize:18,fontWeight:800,color:"var(--text3)"}}>{cur}</span>
                        <input type="number" inputMode="decimal" min="0" step="0.01" value={be.price} onChange={e=>setBe({price:e.target.value,selIdx:null})} style={{...field,paddingLeft:cur.length>1?44:36}}/>
                      </div>
                    </div>
                    {!isLab&&(
                      <div style={{flex:1,minWidth:0}}>
                        <span style={lbl}>Markup</span>
                        <div style={{position:"relative"}}>
                          <input type="number" inputMode="decimal" min="0" step="0.1" value={be.markup} onChange={e=>{const m=e.target.value; setBigEdit(prev=>{const nx={...prev,markup:m}; if(prev.selIdx!=null&&prev.costs?.[prev.selIdx]) nx.price=String(+(prev.costs[prev.selIdx].price*(1+(+m||0)/100)).toFixed(2)); return nx;});}} style={{...field,paddingRight:38,color:"#d97706"}}/>
                          <span style={{position:"absolute",right:16,top:"50%",transform:"translateY(-50%)",fontSize:18,fontWeight:800,color:"#d97706"}}>%</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <span style={lbl}>Remark <span style={{textTransform:"none",letterSpacing:0,fontWeight:600}}>(optional)</span></span>
                    <input value={be.remark} onChange={e=>setBe({remark:e.target.value})} placeholder="Add a note for this line…" style={{...field,fontSize:16,fontWeight:600}}/>
                  </div>

                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"16px 20px",borderRadius:18,background:"linear-gradient(135deg,#ff7a2e,#ff9a5c)",color:"#fff",boxShadow:"0 8px 20px rgba(255,122,46,.35)"}}>
                    <div>
                      <div style={{fontSize:11,fontWeight:800,letterSpacing:".12em",textTransform:"uppercase",opacity:.85}}>Line total</div>
                      <div style={{fontSize:13,fontWeight:600,opacity:.9,marginTop:2}}>{qtyN} × {fmtAmt(priceN)}</div>
                    </div>
                    <div style={{fontSize:32,fontWeight:800,fontFamily:"Rajdhani,sans-serif",lineHeight:1}}>{fmtAmt(qtyN*priceN)}</div>
                  </div>

                  <div style={{display:"flex",gap:12}}>
                    <button onClick={()=>setBigEdit(null)} style={{flex:1,height:54,borderRadius:16,border:"1.5px solid var(--border2)",background:"var(--surface2)",color:"var(--text2)",fontSize:16,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>Cancel</button>
                    <button onClick={saveBigEdit} style={{flex:2,height:54,borderRadius:16,border:"none",background:headBg,color:"#fff",fontSize:17,fontWeight:800,cursor:"pointer",fontFamily:"inherit",boxShadow:"0 6px 16px rgba(37,99,235,.35)"}}>💾 Save changes</button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
        <div style={{marginBottom:14,borderRadius:14,overflow:"hidden",boxShadow:"0 4px 24px rgba(0,0,0,.18)",border:"1px solid var(--border2)"}}>
          {/* Card header */}
          <div style={{background:"linear-gradient(135deg,#1e3a5f,#1d4ed8)",padding:"10px 16px",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:16}}>🔧</span>
              <span style={{fontSize:13,fontWeight:800,color:"#fff",textTransform:"uppercase",letterSpacing:".08em",whiteSpace:"nowrap"}}>{t.wsqtPartsLabour}</span>
              {items.length>0&&(
                <span style={{fontSize:11,color:"rgba(255,255,255,.6)",fontWeight:600}}>
                  {quoteItems.length}/{items.length}
                  <span onClick={()=>setQuoteExcluded(new Set())} style={{color:"#fbbf24",cursor:"pointer",marginLeft:8,textDecoration:"underline"}}>All</span>
                  <span onClick={()=>setQuoteExcluded(new Set(items.map(i=>i.id)))} style={{color:"#fbbf24",cursor:"pointer",marginLeft:8,textDecoration:"underline"}}>None</span>
                </span>
              )}
            </div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
              {!itemsLocked&&<button className="btn btn-sm" onClick={()=>setAddingItem("part")} style={{background:"rgba(255,255,255,.15)",color:"#fff",border:"1px solid rgba(255,255,255,.3)",borderRadius:8,fontWeight:700,fontSize:12}}>+ {t.wsqtPart}</button>}
              {!itemsLocked&&<button className="btn btn-sm" onClick={()=>setAddingItem("labour")} style={{background:"rgba(255,255,255,.15)",color:"#fff",border:"1px solid rgba(255,255,255,.3)",borderRadius:8,fontWeight:700,fontSize:12}}>+ {t.wsqtLabour}</button>}
              {!itemsLocked&&items.length>0&&<button className="btn btn-sm" onClick={()=>setGrpModal(true)} title="Group items by piece of work" style={{background:"#9d174d",color:"#fff",border:"1px solid #f472b6",borderRadius:8,fontWeight:700,fontSize:12}}>🗂 Groups</button>}
              {!itemsLocked&&<button className="btn btn-sm" onClick={()=>setAddingItem("combo")} style={{background:"rgba(251,191,36,.25)",color:"#fff",border:"1px solid rgba(251,191,36,.5)",borderRadius:8,fontWeight:700,fontSize:12}}>⚡ {t.wsqtCombo||"Combo"}</button>}
              {itemsLocked&&!!invoice&&<span title="Delete the invoice to edit these items" style={{fontSize:11,fontWeight:700,color:"rgba(255,255,255,.85)",background:"rgba(0,0,0,.2)",borderRadius:8,padding:"6px 10px",display:"flex",alignItems:"center",gap:5}}>🔒 Invoiced</span>}
              {items.length>0&&<button className="btn btn-sm" onClick={()=>setShowSelOnly(v=>!v)} title="Show only the ticked items"
                style={{background:showSelOnly?"rgba(251,191,36,.35)":"rgba(255,255,255,.15)",color:"#fff",border:`1px solid ${showSelOnly?"rgba(251,191,36,.7)":"rgba(255,255,255,.3)"}`,borderRadius:8,fontWeight:700,fontSize:12}}>
                ☑ {showSelOnly?"Selected only":"Show selected"}
              </button>}
              <button className="btn btn-sm" onClick={toggleHideCosts}
                title={hideCosts?"Costs & markup hidden — click to show":"Hide costs & markup (customer mode)"}
                style={{background:hideCosts?"rgba(248,113,113,.3)":"rgba(255,255,255,.15)",color:"#fff",border:`1px solid ${hideCosts?"rgba(248,113,113,.6)":"rgba(255,255,255,.3)"}`,borderRadius:8,fontWeight:700,fontSize:12}}>
                {hideCosts?"🙈":"👁"}
              </button>
            </div>
          </div>
          {/* Work-group filter chips */}
          {(()=>{
            const gOf=i=>((grpOv[i.id]?.work_group ?? i.work_group)||"").trim();
            const names=[...new Set(items.map(gOf).filter(Boolean))];
            if(!names.length) return null;
            const ungrouped=items.filter(i=>!gOf(i)).length;
            const chip=(key,label,n)=>{ const on=viewGroup===key; return <button key={String(key)} type="button" onClick={()=>setViewGroup(on?null:key)}
              style={{flexShrink:0,padding:"5px 12px",borderRadius:99,border:`1px solid ${on?"#9d174d":"var(--border2)"}`,background:on?"#9d174d":"var(--surface2)",color:on?"#fff":"var(--text)",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>{label} <span style={{opacity:.7,fontWeight:500}}>{n}</span></button>; };
            return <div style={{display:"flex",gap:6,overflowX:"auto",padding:"8px 12px",background:"var(--surface)",borderBottom:"1px solid var(--border)"}}>
              <button type="button" onClick={()=>setViewGroup(null)} style={{flexShrink:0,padding:"5px 12px",borderRadius:99,border:`1px solid ${viewGroup===null?"var(--accent)":"var(--border2)"}`,background:viewGroup===null?"var(--accent)":"var(--surface2)",color:viewGroup===null?"#fff":"var(--text)",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>All <span style={{opacity:.7,fontWeight:500}}>{items.length}</span></button>
              {names.map(n=>chip(n,"🗂 "+n,items.filter(i=>gOf(i)===n).length))}
              {ungrouped>0&&chip("","Other",ungrouped)}
            </div>;
          })()}
          {/* Items body */}
          <div style={{background:"var(--surface)"}}>
          {(()=>{
            if(items.length===0) return <div style={{textAlign:"center",padding:32,color:"var(--text3)",fontSize:14}}>{t.wsqtNoItems}</div>;
            // Manual sort order: falls back to each item's original fetch position so
            // existing jobs (no sort_order set yet) keep displaying exactly as before —
            // only items the user has actually reordered get a real sort_order value.
            const origIndexOf = new Map(items.map((it,i)=>[it.id,i]));
            const effOrder = it => sortOverrides[it.id] ?? (it.sort_order!=null ? +it.sort_order : origIndexOf.get(it.id));
            const allOrdered = items.map(i=>grpOv[i.id]?{...i,...grpOv[i.id]}:i).sort((a,b)=>effOrder(a)-effOrder(b));
            const orderedItems = allOrdered.filter(i=>(!showSelOnly||!quoteExcluded.has(i.id)) && (viewGroup===null||(i.work_group||"").trim()===viewGroup));
            // Work groups (custom "pieces of work"); items without one fall into the Part / Labour sections as before
            const grpOf = i => (i.work_group||"").trim();
            const groupNames = [...new Set(orderedItems.map(grpOf).filter(Boolean))];
            const groupItems = g => orderedItems.filter(i=>grpOf(i)===g);
            // Tick / untick every item of a group for the quote (uses ALL items, even when the list is filtered)
            const groupSelState = g => { const ids=allOrdered.filter(i=>grpOf(i)===g).map(i=>i.id); const on=ids.filter(id=>!quoteExcluded.has(id)).length; return {ids,on}; };
            const toggleGroupSel = g => { const {ids,on}=groupSelState(g); setQuoteExcluded(prev=>{const n=new Set(prev); if(on===ids.length) ids.forEach(id=>n.add(id)); else ids.forEach(id=>n.delete(id)); return n;}); };
            const setGroupDone = (g,done) => applyGroupChanges(groupItems(g).map(i=>({id:i.id,group_done:done}))).catch(e=>alert(e.message));
            const partItems=orderedItems.filter(i=>i.type!=="labour"&&!grpOf(i));
            const labourItems=orderedItems.filter(i=>i.type==="labour"&&!grpOf(i));
            const partTotal=partItems.reduce((s,i)=>s+(+i.total||0),0);
            const labourTotal=labourItems.reduce((s,i)=>s+(+i.total||0),0);
            // Swap this item with its neighbour within its own group (parts reorder
            // only among parts, labour only among labour — matches the on-screen split
            // and what printing groups into). Only the two swapped rows are persisted.
            const moveItem = (item, dir) => {
              if(itemsLocked) return;
              const group = grpOf(item) ? groupItems(grpOf(item)) : item.type==="labour" ? labourItems : partItems;
              const idx = group.findIndex(g=>g.id===item.id);
              const targetIdx = idx+dir;
              if(idx<0||targetIdx<0||targetIdx>=group.length) return;
              const other = group[targetIdx];
              const a = effOrder(item), b = effOrder(other);
              setSortOverrides(prev=>({...prev,[item.id]:b,[other.id]:a}));
              onSaveItem({...item, sort_order:b}).catch(()=>{});
              onSaveItem({...other, sort_order:a}).catch(()=>{});
            };
            const mobileCard=(item,idx,groupLen=1)=>{
              const supCosts=getSupCosts(item.description);
              const isEditingPrice=editPriceId===item.id;
              const isEditingQty=editQtyId===item.id;
              const isEditing=isEditingPrice;
              const displayQty=isEditingQty?(+editQtyVal||1):(+item.qty||1);
              const rowTotal=isEditingPrice?(+editPriceVal||0)*displayQty:isEditingQty?(+item.unit_price||0)*displayQty:+item.total||0;
              const accentColor=item.type==="part"?"var(--blue)":"var(--green)";
              const accentBg=item.type==="part"?"rgba(96,165,250,.1)":"rgba(52,211,153,.1)";
              const accentBorder=item.type==="part"?"rgba(96,165,250,.3)":"rgba(52,211,153,.3)";
              return (
                <div key={item.id} style={{padding:"14px 16px",borderLeft:`4px solid ${accentColor}`,background:idx%2===0?"rgba(96,165,250,.22)":"rgba(251,191,36,.20)",borderBottom:"14px solid #1e3a8a"}}>
                  <div style={{display:"flex",alignItems:"flex-start",gap:10,marginBottom:8}}>
                    <input type="checkbox" checked={!quoteExcluded.has(item.id)}
                      onChange={()=>setQuoteExcluded(prev=>{const n=new Set(prev);n.has(item.id)?n.delete(item.id):n.add(item.id);return n;})}
                      style={{marginTop:4,flexShrink:0,accentColor:accentColor,width:18,height:18,cursor:"pointer"}}/>
                    {(()=>{
                      const mp=mainPartFor(item);
                      const thumb=mp?toImgUrl(mp.image_url):null;
                      return (
                        <span style={{flexShrink:0,fontSize:11,fontWeight:700,padding:"3px 9px",borderRadius:99,background:item.type==="part"?"rgba(96,165,250,.15)":"rgba(52,211,153,.15)",color:item.type==="part"?"var(--blue)":"var(--green)",display:"inline-flex",alignItems:"center",gap:5}}>
                          {thumb
                            ? <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer"
                                onClick={e=>{e.stopPropagation();setLinePartImgLightbox(partPhotoUrls(mp));}}
                                onError={e=>{e.target.style.display="none";}}
                                style={{width:15,height:15,objectFit:"contain",borderRadius:3,cursor:"zoom-in",background:"#fff",flexShrink:0}}/>
                            : <span>{item.type==="part"?"🔩":"👷"}</span>}
                          {item.type==="part"?t.wsqtPart:t.wsqtLabour}
                        </span>
                      );
                    })()}
                    <div style={{flex:1,minWidth:0}}>
                      <div onClick={()=>openBigEdit(item)} style={{fontWeight:700,fontSize:16,lineHeight:1.35,color:"var(--text)",cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":"1px dashed var(--text3)"}}>{descOverrides[item.id]??item.description}</div>
                      {item.part_sku&&<code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--text3)",marginTop:2,display:"block"}}>{item.part_sku}</code>}
                    </div>
                    {!itemsLocked&&<div style={{display:"flex",flexDirection:"column",alignItems:"center",flexShrink:0}}>
                      <button className="btn btn-ghost btn-xs" disabled={idx===0} style={{color:idx===0?"var(--text3)":"var(--text)",opacity:idx===0?.35:1,cursor:idx===0?"default":"pointer",lineHeight:1,padding:"2px 4px"}} title="Move up" onClick={()=>moveItem(item,-1)}>▲</button>
                      <button className="btn btn-ghost btn-xs" disabled={idx===groupLen-1} style={{color:idx===groupLen-1?"var(--text3)":"var(--text)",opacity:idx===groupLen-1?.35:1,cursor:idx===groupLen-1?"default":"pointer",lineHeight:1,padding:"2px 4px"}} title="Move down" onClick={()=>moveItem(item,1)}>▼</button>
                      <button className="btn btn-ghost btn-xs" style={{color:"var(--red)",fontSize:16}} onClick={()=>onDeleteItem(item.id)}>🗑</button>
                    </div>}
                  </div>
                  {!hideCosts&&getNoStock(item.description).length>0&&(<div style={{fontSize:11,fontWeight:700,color:"var(--red)",marginTop:4,marginBottom:4}}>🚫 No stock: {getNoStock(item.description).join(", ")}</div>)}
                  {!hideCosts&&supCosts.length>0&&(
                    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
                      {supCosts.map((sc,i)=>{
                        const sellP=+(sc.price*(1+defaultMarkup/100)).toFixed(2);
                        const isShop=!!sc.isShop;
                        return (
                        <span key={i}
                          onClick={()=>isShop?setWsShopPartView({...sc,currentItem:item}):setPricePopup({item,costs:getSupCosts(item.description),markup:String(defaultMarkup),selIdx:i})}
                          title={defaultMarkup>0?`Cost ${fmtAmt(sc.price)} + ${defaultMarkup}% = ${fmtAmt(sellP)}`:"Click to set cost price"}
                          style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,fontSize:11,fontWeight:600,cursor:"pointer",borderRadius:4,padding:"2px 8px",minWidth:180,color:isShop?"#14532d":"#78350f",background:isShop?"rgba(52,211,153,.15)":"rgba(251,191,36,.18)",border:`1px solid ${isShop?"rgba(52,211,153,.4)":"rgba(251,191,36,.5)"}`}}>
                          <span>{isShop?"🏪":"💰"} {sc.name}</span>
                          <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:800,fontSize:12,color:"#1d4ed8",flexShrink:0}}>{i===0&&supCosts.length>1?"⭐ ":""}{fmtAmt(sc.price)}</span>
                        </span>
                        );
                      })}
                    </div>
                  )}
                  {!hideCosts&&renderPending(item)}
                  <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",background:accentBg,border:`1px solid ${accentBorder}`,borderRadius:item.type==="part"?"8px 8px 0 0":"8px",padding:"8px 10px"}}>
                    <div style={{display:"flex",alignItems:"center",gap:4}}>
                      <span style={{fontSize:11,color:accentColor,fontWeight:700,opacity:.8}}>{t.qty}</span>
                      {isEditingQty
                        ?<input autoFocus type="number" min="1" step="1" value={editQtyVal} onChange={e=>setEditQtyVal(e.target.value)} onBlur={()=>commitQty(item)} onKeyDown={e=>{if(e.key==="Enter")commitQty(item);if(e.key==="Escape")setEditQtyId(null);}} style={{width:52,textAlign:"center",fontFamily:"Rajdhani,sans-serif",fontSize:14,fontWeight:700,padding:"2px 6px",borderRadius:6,border:`1px solid ${accentColor}`,background:"var(--surface2)",color:"var(--text1)"}}/>
                        :<span onClick={()=>openBigEdit(item)} style={{fontWeight:700,fontSize:15,cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":`1px dashed ${accentColor}`,color:"var(--text)"}}>{item.qty}</span>
                      }
                    </div>
                    <span style={{color:accentColor,fontWeight:700,opacity:.6}}>×</span>
                    <div style={{display:"flex",alignItems:"center",gap:4}}>
                      <span style={{fontSize:11,color:accentColor,fontWeight:700,opacity:.8}}>{t.wsqtPrice}</span>
                      {isEditingPrice
                        ?<input autoFocus type="number" min="0" step="0.01" value={editPriceVal} onChange={e=>setEditPriceVal(e.target.value)} onBlur={()=>commitPrice(item)} onKeyDown={e=>{if(e.key==="Enter")commitPrice(item);if(e.key==="Escape")setEditPriceId(null);}} style={{width:80,fontFamily:"Rajdhani,sans-serif",fontSize:14,fontWeight:700,padding:"2px 6px",borderRadius:6,border:`1px solid ${accentColor}`,background:"var(--surface2)",color:"var(--text1)"}}/>
                        :<span onClick={()=>openBigEdit(item)} style={{fontWeight:700,fontSize:15,fontFamily:"Rajdhani,sans-serif",cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":`1px dashed ${accentColor}`,color:"var(--text)"}}>{fmtAmt(item.unit_price)}</span>
                      }
                    </div>
                    <span style={{color:accentColor,fontWeight:700,opacity:.6}}>=</span>
                    <span style={{fontWeight:800,fontSize:16,fontFamily:"Rajdhani,sans-serif",color:accentColor,marginLeft:"auto"}}>{fmtAmt(rowTotal)}</span>
                  </div>
                  {item.type==="part"&&(
                    <div style={{display:"flex",alignItems:"center",gap:6,background:"rgba(251,191,36,.07)",borderRadius:"0 0 8px 8px",padding:"5px 10px",borderTop:"1px solid rgba(251,191,36,.15)"}}>
                      {!hideCosts&&<>
                        {+(item.cost_price||0)>0&&<>
                          <span style={{fontSize:10,color:"var(--text3)",fontWeight:600,flexShrink:0}}>{t.wsqtCost}</span>
                          <span style={{fontFamily:"Rajdhani,sans-serif",fontSize:12,color:"var(--text2)",flexShrink:0}}>{fmtAmt(item.cost_price)}</span>
                          <span style={{fontSize:10,color:"var(--text3)"}}>·</span>
                        </>}
                        <span style={{fontSize:10,color:"var(--text3)",fontWeight:600,flexShrink:0}}>{t.wsqtMarkup}</span>
                        {editMarkupId===item.id
                          ?<input autoFocus type="number" min="0" step="0.1" value={editMarkupVal} onChange={e=>setEditMarkupVal(e.target.value)} onBlur={()=>commitMarkup(item)} onKeyDown={e=>{if(e.key==="Enter")commitMarkup(item);if(e.key==="Escape")setEditMarkupId(null);}} style={{width:56,fontFamily:"Rajdhani,sans-serif",fontSize:13,fontWeight:700,padding:"2px 5px",borderRadius:5,border:"1px solid #f59e0b",background:"var(--surface2)",color:"var(--text1)"}}/>
                          :<span onClick={()=>openBigEdit(item)} style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:13,cursor:itemsLocked?"default":"pointer",color:"#f59e0b",borderBottom:itemsLocked?"none":"1px dashed rgba(251,191,36,.4)"}}>{item.markup_pct||0}%</span>
                        }
                      </>}
                      <button type="button" disabled={itemsLocked} onClick={()=>onSaveItem({...item,price_locked:!item.price_locked})}
                        title={item.price_locked?"Price locked — new supplier quotes won't change it. Tap to unlock":"Tap to lock this price so new supplier quotes can't change it"}
                        style={{display:"inline-flex",alignItems:"center",gap:4,marginLeft:"auto",fontSize:11,fontWeight:700,padding:"3px 9px",borderRadius:99,border:item.price_locked?"1px solid #ff7a2e":"1px solid var(--border2)",background:item.price_locked?"#ff7a2e":"var(--surface)",color:item.price_locked?"#fff":"var(--text3)",cursor:itemsLocked?"default":"pointer"}}>
                        {item.price_locked?"🔒":"🔓"}{item.price_locked?" locked":""}
                      </button>
                    </div>
                  )}
                  <div style={{display:"flex",gap:8,alignItems:"center",marginTop:6,flexWrap:"wrap"}}>
                    <select disabled={itemsLocked} value={partTypeOverrides[item.id]??item.part_type??""} onChange={e=>commitPartType(item,e.target.value)}
                      style={{fontSize:11,padding:"3px 6px",borderRadius:6,border:"1px solid var(--border)",background:"var(--surface2)",color:"var(--text)",flex:"0 0 auto"}}>
                      <option value="">— Part Type —</option>
                      <option value="New-Replacement">New-Replacement</option>
                      <option value="Original Parts">Original Parts</option>
                      <option value="Used Parts">Used Parts</option>
                      <option value="Repair">Repair</option>
                      <option value="Repair & Paint">Repair & Paint</option>
                    </select>
                    {editRemarkId===item.id
                      ?<input autoFocus type="text" value={editRemarkVal} onChange={e=>setEditRemarkVal(e.target.value)}
                          onBlur={()=>commitRemark(item)} onKeyDown={e=>{if(e.key==="Enter")commitRemark(item);if(e.key==="Escape")setEditRemarkId(null);}}
                          placeholder="Remark" style={{flex:1,minWidth:100,fontSize:12,padding:"3px 8px",borderRadius:6,border:"1px solid var(--accent)",background:"var(--surface2)",color:"var(--text)"}}/>
                      :<span onClick={()=>{if(!itemsLocked){setEditRemarkId(item.id);setEditRemarkVal(remarkOverrides[item.id]??item.remark??"");}}}
                          style={{flex:1,fontSize:12,color:(remarkOverrides[item.id]??item.remark)?"var(--text)":"var(--text3)",cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":"1px dashed var(--text3)",paddingBottom:1}}>
                          {(remarkOverrides[item.id]??item.remark)||"Remark..."}
                        </span>
                    }
                  </div>
                </div>
              );
            };
            const desktopRow=(item,idx=0,groupLen=1)=>{
              const supCosts=getSupCosts(item.description);
              const isEditing=editPriceId===item.id;
              return (
              <tr key={item.id} style={{opacity:quoteExcluded.has(item.id)?0.5:1}}>
                <td style={{width:32,textAlign:"center"}}>
                  <input type="checkbox" checked={!quoteExcluded.has(item.id)}
                    onChange={()=>setQuoteExcluded(prev=>{const n=new Set(prev);n.has(item.id)?n.delete(item.id):n.add(item.id);return n;})}
                    style={{cursor:"pointer",accentColor:item.type==="part"?"var(--blue)":"var(--green)"}}/>
                </td>
                <td>{(()=>{
                  const mp=mainPartFor(item);
                  const thumb=mp?toImgUrl(mp.image_url):null;
                  return (
                    <span className="badge" style={{background:item.type==="part"?"rgba(96,165,250,.12)":"rgba(52,211,153,.12)",color:item.type==="part"?"var(--blue)":"var(--green)",display:"inline-flex",alignItems:"center",gap:5}}>
                      {thumb
                        ? <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer"
                            onClick={e=>{e.stopPropagation();setLinePartImgLightbox(partPhotoUrls(mp));}}
                            onError={e=>{e.target.style.display="none";}}
                            style={{width:15,height:15,objectFit:"contain",borderRadius:3,cursor:"zoom-in",background:"#fff",flexShrink:0}}/>
                        : <span>{item.type==="part"?"🔩":"👷"}</span>}
                      {item.type==="part"?t.wsqtPart:t.wsqtLabour}
                    </span>
                  );
                })()}</td>
                <td style={{fontWeight:500}}>
                  <span onClick={()=>{if(!itemsLocked){setEditDescId(item.id);setEditDescVal(descOverrides[item.id]??item.description??"");}}} style={{cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":"1px dashed var(--text3)",paddingBottom:1}}>{descOverrides[item.id]??item.description}</span>
                  {item.part_sku&&<code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)",marginLeft:8}}>{item.part_sku}</code>}
                  <button title="Search this part on Google"
                    onClick={()=>{
                      // vehicle_model/engine_no on SA eNaTIS-scanned jobs are often the
                      // manufacturer's own internal disc codes (e.g. "BZ071H"), not a real
                      // model name or engine code — useless for search. VIN is the one
                      // internationally standard identifier we can trust here.
                      const q=[descOverrides[item.id]??item.description,job.vehicle_year,job.vehicle_make,job.vin].filter(Boolean).join(" ");
                      window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`,"_blank","noopener,noreferrer");
                    }}
                    style={{marginLeft:6,background:"none",border:"none",cursor:"pointer",fontSize:12,padding:2,verticalAlign:"middle"}}>🔍</button>
                  {job.vin&&/MERCEDES/i.test(job.vehicle_make||"")&&(
                    <button title={`Copy VIN (${job.vin}) and open Mercedes-Benz USA parts catalog — paste it into the VIN search there`}
                      onClick={()=>{
                        // mbparts.mbusa.com has no VIN query-param we can prefill — it's a
                        // JS-driven search box on the homepage — so copy the VIN and hand
                        // off, rather than open a stale/blank deep link.
                        try{ navigator.clipboard.writeText(job.vin); }catch{/* clipboard unavailable */}
                        window.open("https://mbparts.mbusa.com/","_blank","noopener,noreferrer");
                      }}
                      style={{marginLeft:4,background:"none",border:"none",cursor:"pointer",fontSize:12,padding:2,verticalAlign:"middle"}}>🚚</button>
                  )}
                  {!hideCosts&&getNoStock(item.description).length>0&&(<div style={{fontSize:11,fontWeight:700,color:"var(--red)",marginTop:4,marginBottom:4}}>🚫 No stock: {getNoStock(item.description).join(", ")}</div>)}
                  {!hideCosts&&supCosts.length>0&&(
                    <div style={{display:"flex",flexDirection:"column",gap:3,marginTop:4}}>
                      {supCosts.map((sc,i)=>{
                        const sellP=+(sc.price*(1+defaultMarkup/100)).toFixed(2);
                        const isShop=!!sc.isShop;
                        return (
                        <span key={i} title={isShop?(sc.part_id?`Part# ${sc.part_id} — click for details`:"Click for spare shop details"):(defaultMarkup>0?`Cost ${fmtAmt(sc.price)} + ${defaultMarkup}% = ${fmtAmt(sellP)}`:"Click to set cost price")}
                          onClick={()=>isShop?setWsShopPartView({...sc,currentItem:item}):setPricePopup({item,costs:getSupCosts(item.description),markup:String(defaultMarkup),selIdx:i})}
                          style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,fontSize:10,fontWeight:600,cursor:"pointer",borderRadius:4,padding:"2px 8px",color:isShop?"#14532d":"#78350f",background:isShop?"rgba(22,163,74,.15)":"rgba(251,191,36,.18)",border:isShop?"1px solid rgba(22,163,74,.4)":"1px solid rgba(251,191,36,.5)"}}>
                          <span>{isShop?"🏪":"💰"} {sc.name}{isShop&&sc.sku?<> · <code style={{fontFamily:"DM Mono,monospace",fontSize:9}}>{sc.sku}</code></>:""}</span>
                          <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:800,fontSize:11,color:"#1d4ed8",flexShrink:0}}>{i===0&&supCosts.length>1?"⭐ ":""}{fmtAmt(sc.price)}</span>
                        </span>
                        );
                      })}
                    </div>
                  )}
                  {!hideCosts&&<div style={{marginTop:4}}>{renderPending(item)}</div>}
                </td>
                <td style={{width:120,verticalAlign:"middle"}}>
                  <select disabled={itemsLocked} value={partTypeOverrides[item.id]??item.part_type??""} onChange={e=>commitPartType(item,e.target.value)}
                    style={{width:"100%",fontSize:11,padding:"3px 5px",borderRadius:6,border:"1px solid var(--border)",background:"var(--surface2)",color:"var(--text)",cursor:itemsLocked?"default":"pointer"}}>
                    <option value=""></option>
                    <option value="New-Replacement">New-Replacement</option>
                    <option value="Original Parts">Original Parts</option>
                    <option value="Used Parts">Used Parts</option>
                    <option value="Repair">Repair</option>
                    <option value="Repair & Paint">Repair & Paint</option>
                  </select>
                </td>
                <td style={{width:130,verticalAlign:"middle"}}>
                  {editRemarkId===item.id
                    ?<input autoFocus type="text" value={editRemarkVal} onChange={e=>setEditRemarkVal(e.target.value)}
                        onBlur={()=>commitRemark(item)} onKeyDown={e=>{if(e.key==="Enter")commitRemark(item);if(e.key==="Escape")setEditRemarkId(null);}}
                        style={{width:"100%",fontSize:12,padding:"3px 6px",borderRadius:6,border:"1px solid var(--accent)",background:"var(--surface2)",color:"var(--text)"}}/>
                    :<span onClick={()=>{if(!itemsLocked){setEditRemarkId(item.id);setEditRemarkVal(remarkOverrides[item.id]??item.remark??"");}}}
                        style={{fontSize:12,color:(remarkOverrides[item.id]??item.remark)?"var(--text)":"var(--text3)",cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":"1px dashed var(--text3)",paddingBottom:1,display:"block",minHeight:18}}>
                        {(remarkOverrides[item.id]??item.remark)||"—"}
                      </span>
                  }
                </td>
                <td style={{textAlign:"right"}}>
                  {editQtyId===item.id
                    ?<input autoFocus type="number" min="1" step="1" value={editQtyVal} onChange={e=>setEditQtyVal(e.target.value)} onBlur={()=>commitQty(item)} onKeyDown={e=>{if(e.key==="Enter")commitQty(item);if(e.key==="Escape")setEditQtyId(null);}} style={{width:52,textAlign:"center",fontFamily:"Rajdhani,sans-serif",fontSize:13,fontWeight:700,padding:"2px 6px",borderRadius:6,border:"1px solid var(--accent)",background:"var(--surface2)"}}/>
                    :<span onClick={()=>{if(!itemsLocked){setEditQtyId(item.id);setEditQtyVal(String(item.qty||1));setEditPriceId(null);}}} title={itemsLocked?"":"Click to edit qty"} style={{cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":"1px dashed var(--text3)",paddingBottom:1}}>{item.qty}</span>
                  }
                </td>
                <td style={{textAlign:"right",fontFamily:"Rajdhani,sans-serif",minWidth:110}}>
                  {isEditing
                    ?<input autoFocus type="number" min="0" step="0.01" value={editPriceVal} onChange={e=>setEditPriceVal(e.target.value)} onBlur={()=>commitPrice(item)} onKeyDown={e=>{if(e.key==="Enter")commitPrice(item);if(e.key==="Escape")setEditPriceId(null);}} style={{width:90,textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontSize:13,fontWeight:700,padding:"2px 6px",borderRadius:6,border:"1px solid var(--accent)",background:"var(--surface2)"}}/>
                    :<span onClick={()=>{if(!itemsLocked){setEditPriceId(item.id);setEditPriceVal(String(item.unit_price||0));setEditMarkupId(null);}}} title={itemsLocked?"":"Click to edit price"} style={{cursor:itemsLocked?"default":"pointer",borderBottom:itemsLocked?"none":"1px dashed var(--text3)",paddingBottom:1}}>{fmtAmt(item.unit_price)}</span>
                  }
                  {!hideCosts&&item.type==="part"&&(
                    <div style={{fontSize:10,color:"var(--text3)",marginTop:2,textAlign:"right",display:"flex",alignItems:"center",justifyContent:"flex-end",gap:3}}>
                      {+(item.cost_price||0)>0&&<span style={{color:"var(--text3)"}}>Cost {fmtAmt(item.cost_price)} ·</span>}
                      {editMarkupId===item.id
                        ?<input autoFocus type="number" min="0" step="0.1" value={editMarkupVal} onChange={e=>setEditMarkupVal(e.target.value)} onBlur={()=>commitMarkup(item)} onKeyDown={e=>{if(e.key==="Enter")commitMarkup(item);if(e.key==="Escape")setEditMarkupId(null);}} style={{width:50,textAlign:"right",fontFamily:"Rajdhani,sans-serif",fontSize:11,padding:"1px 4px",borderRadius:4,border:"1px solid #f59e0b",background:"var(--surface2)",color:"#f59e0b"}}/>
                        :<span onClick={()=>{if(!itemsLocked){setEditMarkupId(item.id);setEditMarkupVal(String(item.markup_pct||0));setEditPriceId(null);}}} title={itemsLocked?"":"Click to edit markup %"} style={{cursor:itemsLocked?"default":"pointer",color:"#f59e0b",fontWeight:600,borderBottom:itemsLocked?"none":"1px dashed rgba(251,191,36,.4)"}}>+{item.markup_pct||0}%</span>
                      }
                      <span>markup</span>
                    </div>
                  )}
                  {item.type==="part"&&(
                    <div style={{display:"flex",justifyContent:"flex-end",marginTop:2}}>
                      <button type="button" disabled={itemsLocked} onClick={()=>onSaveItem({...item,price_locked:!item.price_locked})}
                        title={item.price_locked?"Price locked — new supplier quotes won't change it. Click to unlock":"Click to lock this price so new supplier quotes can't change it"}
                        style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:9,fontWeight:700,padding:"1px 7px",borderRadius:99,border:item.price_locked?"1px solid #ff7a2e":"1px solid var(--border2)",background:item.price_locked?"#ff7a2e":"var(--surface)",color:item.price_locked?"#fff":"var(--text3)",cursor:itemsLocked?"default":"pointer"}}>
                        {item.price_locked?"🔒":"🔓"}{item.price_locked?" locked":""}
                      </button>
                    </div>
                  )}
                </td>
                <td style={{textAlign:"right",fontWeight:700,fontFamily:"Rajdhani,sans-serif",color:"var(--accent)"}}>{fmtAmt(isEditing?(+editPriceVal||0)*(editQtyId===item.id?+editQtyVal||1:+item.qty||1):editQtyId===item.id?(+item.unit_price||0)*(+editQtyVal||1):item.total)}</td>
                <td style={{whiteSpace:"nowrap"}}>
                  {!itemsLocked&&<>
                    <button className="btn btn-ghost btn-xs" disabled={idx===0} style={{color:idx===0?"var(--text3)":"var(--text)",opacity:idx===0?.35:1,cursor:idx===0?"default":"pointer",padding:"0 3px"}} title="Move up" onClick={()=>moveItem(item,-1)}>▲</button>
                    <button className="btn btn-ghost btn-xs" disabled={idx===groupLen-1} style={{color:idx===groupLen-1?"var(--text3)":"var(--text)",opacity:idx===groupLen-1?.35:1,cursor:idx===groupLen-1?"default":"pointer",padding:"0 3px"}} title="Move down" onClick={()=>moveItem(item,1)}>▼</button>
                    <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}} onClick={()=>onDeleteItem(item.id)}>✕</button>
                  </>}
                </td>
              </tr>
              );
            };
            if(isMobile) return (
              <div style={{display:"flex",flexDirection:"column"}}>
                {groupNames.flatMap(g=>{
                  const gi=groupItems(g); const sub=gi.reduce((s,i)=>s+(+i.total||0),0); const done=gi.every(i=>i.group_done);
                  return [
                    <div key={"gh-"+g} style={{padding:"8px 16px",background:done?"#475569":"#9d174d",color:"#fff",borderLeft:`3px solid ${done?"#94a3b8":"#f472b6"}`,display:"flex",alignItems:"center",gap:10,fontSize:13,fontWeight:700}}>
                      {(()=>{const {ids,on}=groupSelState(g); return <input type="checkbox" checked={on===ids.length} ref={el=>{if(el)el.indeterminate=on>0&&on<ids.length;}} onChange={()=>toggleGroupSel(g)} title="Select / unselect all items in this group" style={{width:18,height:18,accentColor:"#60a5fa",cursor:"pointer",flexShrink:0}}/>;})()}
                      <span style={{flex:1,minWidth:0,textDecoration:done?"line-through":"none",opacity:done?.7:1}}>🗂 {g} <span style={{fontWeight:400,color:"rgba(255,255,255,.8)",marginLeft:4,fontSize:11}}>{groupSelState(g).on}/{groupSelState(g).ids.length} selected</span></span>
                      <label title="Mark this work as done" style={{display:"flex",alignItems:"center",gap:3,fontSize:11,fontWeight:600,cursor:wsLocked?"default":"pointer"}}><input type="checkbox" checked={done} disabled={wsLocked} onChange={()=>setGroupDone(g,!done)} style={{width:15,height:15,accentColor:"var(--green)"}}/>Done</label>
                      {done&&<span style={{fontSize:11,color:"#fff"}}>✅ Done</span>}
                      <span style={{fontFamily:"Rajdhani,sans-serif",color:"#fff",fontSize:14}}>{fmtAmt(sub)}</span>
                    </div>,
                    ...gi.map((item,idx)=>mobileCard(item,idx,gi.length)),
                    <div key={"gs-"+g} style={{height:6,background:"var(--surface3)"}}/>,
                  ];
                })}
                {partItems.length>0&&<div style={{padding:"6px 16px",background:"rgba(96,165,250,.07)",borderLeft:"3px solid var(--blue)",fontSize:11,fontWeight:700,color:"var(--blue)",letterSpacing:".04em"}}>🔩 {t.wsqtPart} <span style={{fontWeight:400,color:"var(--text3)",marginLeft:4}}>{partItems.length} item{partItems.length!==1?"s":""}</span></div>}
                {partItems.map((item,idx)=>mobileCard(item,idx,partItems.length))}
                {partItems.length>0&&<div style={{display:"flex",justifyContent:"space-between",padding:"5px 16px 5px 19px",background:"rgba(96,165,250,.04)",borderLeft:"3px solid rgba(96,165,250,.4)",fontSize:12,fontWeight:700,color:"var(--blue)"}}><span>Parts subtotal</span><span style={{fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(partTotal)}</span></div>}
                {partItems.length>0&&labourItems.length>0&&<div style={{height:6,background:"var(--surface3)"}}/>}
                {labourItems.length>0&&<div style={{padding:"6px 16px",background:"#166534",borderLeft:"3px solid #4ade80",fontSize:11,fontWeight:700,color:"#fff",letterSpacing:".04em"}}>👷 {t.wsqtLabour} <span style={{fontWeight:400,color:"rgba(255,255,255,.8)",marginLeft:4}}>{labourItems.length} item{labourItems.length!==1?"s":""}</span></div>}
                {labourItems.map((item,idx)=>mobileCard(item,idx,labourItems.length))}
                {labourItems.length>0&&<div style={{display:"flex",justifyContent:"space-between",padding:"5px 16px 5px 19px",background:"rgba(52,211,153,.04)",borderLeft:"3px solid rgba(52,211,153,.4)",fontSize:12,fontWeight:700,color:"var(--green)"}}><span>Labour subtotal</span><span style={{fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(labourTotal)}</span></div>}
                <div style={{borderTop:"2px solid var(--border2)",padding:"10px 16px",display:"flex",flexDirection:"column",alignItems:"flex-end",gap:3}}>
                  {settings.vat_number&&(settings.tax_rate||0)>0&&<div style={{fontSize:12,color:"var(--text3)"}}>{t.subtotal}: <strong style={{color:"var(--text)",fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(quoteSubtotal)}</strong></div>}
                  {settings.vat_number&&(settings.tax_rate||0)>0&&<div style={{fontSize:12,color:"var(--text3)"}}>VAT ({settings.tax_rate}%): <strong style={{fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(quoteTax)}</strong></div>}
                  <div style={{fontSize:15,fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",whiteSpace:"nowrap"}}>{t.total}: {fmtAmt(quoteTotal)}</div>
                </div>
              </div>
            );
            return (
              <div style={{overflowX:"auto"}}>
              <table className="tbl" style={{width:"100%",minWidth:780}}>
                <thead><tr>
                  <th style={{width:32}}></th>
                  <th style={{width:80,whiteSpace:"nowrap"}}>{t.wsqtType}</th>
                  <th>{t.wsqPdfDescription}</th>
                  <th style={{width:120,whiteSpace:"nowrap"}}>Part Type</th>
                  <th style={{width:130}}>Remark</th>
                  <th style={{width:50,textAlign:"right"}}>{t.qty}</th>
                  <th style={{width:120,textAlign:"right"}}>{t.unitPrice}</th>
                  <th style={{width:100,textAlign:"right"}}>{t.total}</th>
                  <th style={{width:32}}></th>
                </tr></thead>
                <tbody>
                  {groupNames.flatMap(g=>{
                    const gi=groupItems(g); const sub=gi.reduce((s,i)=>s+(+i.total||0),0); const done=gi.every(i=>i.group_done);
                    return [
                      <tr key={"gh-"+g} style={{background:done?"#475569":"#9d174d"}}>
                        <td colSpan={9} style={{padding:"8px 12px",borderBottom:`1px solid ${done?"#94a3b8":"#f472b6"}`,borderLeft:`3px solid ${done?"#94a3b8":"#f472b6"}`}}>
                          <div style={{display:"flex",alignItems:"center",gap:10,fontWeight:700,fontSize:13,color:"#fff"}}>
                            {(()=>{const {ids,on}=groupSelState(g); return <input type="checkbox" checked={on===ids.length} ref={el=>{if(el)el.indeterminate=on>0&&on<ids.length;}} onChange={()=>toggleGroupSel(g)} title="Select / unselect all items in this group" style={{width:16,height:16,accentColor:"#60a5fa",cursor:"pointer"}}/>;})()}
                            <span style={{textDecoration:done?"line-through":"none",opacity:done?.7:1}}>🗂 {g}</span>
                            <span style={{fontWeight:400,color:"rgba(255,255,255,.8)",fontSize:11}}>{groupSelState(g).on}/{groupSelState(g).ids.length} selected</span>
                            <label title="Mark this work as done" style={{display:"flex",alignItems:"center",gap:4,fontSize:11,fontWeight:600,cursor:wsLocked?"default":"pointer"}}><input type="checkbox" checked={done} disabled={wsLocked} onChange={()=>setGroupDone(g,!done)} style={{width:14,height:14,accentColor:"var(--green)"}}/>{done?"✅ Done":"Done"}</label>
                            <span style={{marginLeft:"auto",fontFamily:"Rajdhani,sans-serif",fontSize:14}}>{fmtAmt(sub)}</span>
                          </div>
                        </td>
                      </tr>,
                      ...gi.map((it,idx)=>desktopRow(it,idx,gi.length)),
                      <tr key={"gs-"+g}><td colSpan={9} style={{height:6,background:"var(--surface3)",padding:0}}/></tr>,
                    ];
                  })}
                  {partItems.length>0&&<tr style={{background:"rgba(96,165,250,.07)"}}><td colSpan={9} style={{padding:"7px 12px",fontWeight:700,fontSize:11,color:"var(--blue)",borderBottom:"1px solid rgba(96,165,250,.2)",letterSpacing:".04em"}}>🔩 {t.wsqtPart} <span style={{fontWeight:400,color:"var(--text3)",marginLeft:6}}>{partItems.length} item{partItems.length!==1?"s":""}</span></td></tr>}
                  {partItems.map((it,idx)=>desktopRow(it,idx,partItems.length))}
                  {partItems.length>0&&<tr style={{background:"rgba(96,165,250,.04)"}}><td colSpan={7} style={{textAlign:"right",fontWeight:600,fontSize:11,color:"var(--text2)",padding:"5px 12px"}}>Parts subtotal</td><td style={{textAlign:"right",fontWeight:700,fontFamily:"Rajdhani,sans-serif",color:"var(--blue)",padding:"5px 8px"}}>{fmtAmt(partTotal)}</td><td/></tr>}
                  {partItems.length>0&&labourItems.length>0&&<tr><td colSpan={9} style={{height:6,background:"var(--surface3)",padding:0}}/></tr>}
                  {labourItems.length>0&&<tr style={{background:"rgba(52,211,153,.07)"}}><td colSpan={9} style={{padding:"7px 12px",fontWeight:700,fontSize:11,color:"#fff",background:"#166534",borderBottom:"1px solid #4ade80",letterSpacing:".04em"}}>👷 {t.wsqtLabour} <span style={{fontWeight:400,color:"rgba(255,255,255,.8)",marginLeft:6}}>{labourItems.length} item{labourItems.length!==1?"s":""}</span></td></tr>}
                  {labourItems.map((it,idx)=>desktopRow(it,idx,labourItems.length))}
                  {labourItems.length>0&&<tr style={{background:"rgba(52,211,153,.04)"}}><td colSpan={7} style={{textAlign:"right",fontWeight:600,fontSize:11,color:"var(--text2)",padding:"5px 12px"}}>Labour subtotal</td><td style={{textAlign:"right",fontWeight:700,fontFamily:"Rajdhani,sans-serif",color:"var(--green)",padding:"5px 8px"}}>{fmtAmt(labourTotal)}</td><td/></tr>}
                  <tr style={{borderTop:"2px solid var(--border2)"}}>
                    <td colSpan={7} style={{textAlign:"right",padding:"8px 12px",verticalAlign:"middle"}}>
                      {settings.vat_number&&(settings.tax_rate||0)>0&&<div style={{fontSize:12,color:"var(--text3)"}}>{t.subtotal}: <span style={{fontFamily:"Rajdhani,sans-serif",color:"var(--text)"}}>{fmtAmt(quoteSubtotal)}</span></div>}
                      {settings.vat_number&&(settings.tax_rate||0)>0&&<div style={{fontSize:12,color:"var(--text3)"}}>VAT ({settings.tax_rate}%): <span style={{fontFamily:"Rajdhani,sans-serif",color:"var(--text)"}}>{fmtAmt(quoteTax)}</span></div>}
                    </td>
                    <td style={{textAlign:"right",padding:"8px 8px",verticalAlign:"middle",whiteSpace:"nowrap"}}><div style={{fontSize:15,fontWeight:800,fontFamily:"Rajdhani,sans-serif",color:"var(--accent)"}}>{t.total}: {fmtAmt(quoteTotal)}</div></td>
                    <td/>
                  </tr>
                </tbody>
              </table>
              </div>
            );
          })()}
          {/* ── Description edit popup ── */}
          {editDescId&&(()=>{
            const editItem=items.find(i=>i.id===editDescId);
            if(!editItem) return null;
            return (
              <div style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.45)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
                onClick={()=>setEditDescId(null)}>
                <div style={{background:"var(--surface)",borderRadius:16,padding:24,width:"100%",maxWidth:460,boxShadow:"0 8px 40px rgba(0,0,0,.3)"}}
                  onClick={e=>e.stopPropagation()}>
                  <div style={{fontWeight:700,fontSize:15,marginBottom:4}}>Edit Description</div>
                  <div style={{fontSize:12,color:"var(--text3)",marginBottom:14}}>{editItem.type==="part"?"🔩 Part":"👷 Labour"}{editItem.part_sku&&<> · <code style={{fontFamily:"DM Mono,monospace"}}>{editItem.part_sku}</code></>}</div>
                  <textarea autoFocus rows={4} value={editDescVal} onChange={e=>setEditDescVal(e.target.value)}
                    onKeyDown={e=>{if(e.key==="Escape")setEditDescId(null);}}
                    style={{width:"100%",resize:"vertical",fontSize:14,fontWeight:600,padding:"10px 12px",borderRadius:10,border:"1px solid var(--accent)",background:"var(--surface2)",color:"var(--text)",fontFamily:"inherit",lineHeight:1.5}}/>
                  <div style={{display:"flex",gap:10,marginTop:14}}>
                    <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setEditDescId(null)}>Cancel</button>
                    <button className="btn btn-primary" style={{flex:2}} onClick={()=>commitDesc(editItem)}>Save</button>
                  </div>
                </div>
              </div>
            );
          })()}
          {/* ── Supplier quote requests + PO status ── */}
          {(()=>{
            const jobReqs=wsSupplierRequests.filter(r=>r.job_id===job.id);
            if(!jobReqs.length&&!wsPurchaseOrders.length) return null;
            const PO_C={draft:"var(--text3)",sent:"var(--blue)",partial:"var(--yellow)",received:"var(--green)",cancelled:"var(--red)"};
            const PO_BG={draft:"var(--surface3)",sent:"rgba(96,165,250,.12)",partial:"rgba(251,191,36,.12)",received:"rgba(52,211,153,.12)",cancelled:"rgba(248,113,113,.12)"};
            return (
              <div style={{borderTop:"1px solid var(--border)",padding:"8px 16px",display:"flex",flexDirection:"column",gap:5}}>
                <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",marginBottom:2}}>{t.wsqtSupplierQuotes}</div>
                {jobReqs.map(r=>{
                  const hasQuote=wsSupplierQuotes.find(q=>q.request_id===r.id);
                  const hasReply=sqReplies.find(rep=>rep.request_id===r.id);
                  const po=wsPurchaseOrders.find(p=>p.supplier_id&&r.supplier_id&&String(p.supplier_id)===String(r.supplier_id))||wsPurchaseOrders.find(p=>p.supplier_name===r.supplier_name);
                  return (
                    <div key={r.id} style={{display:"flex",alignItems:"center",gap:8,fontSize:12}}>
                      <span style={{flex:1,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.supplier_name||r.supplier_phone||"Unknown"}</span>
                      {hasQuote
                        ? <span style={{fontSize:10,fontWeight:700,color:"var(--green)",background:"rgba(52,211,153,.1)",borderRadius:5,padding:"2px 7px",flexShrink:0}}>✅ Quoted</span>
                        : hasReply
                          ? <span style={{fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.1)",borderRadius:5,padding:"2px 7px",flexShrink:0}}>📲 App Reply</span>
                          : <span style={{fontSize:10,fontWeight:600,color:"var(--text3)",background:"var(--surface3)",borderRadius:5,padding:"2px 7px",flexShrink:0}}>⏳ Pending</span>
                      }
                      {po&&(
                        <button onClick={()=>onViewPO?.(po.id)}
                          style={{fontSize:10,fontWeight:700,borderRadius:5,padding:"2px 8px",border:"none",cursor:"pointer",background:PO_BG[po.status]||PO_BG.draft,color:PO_C[po.status]||PO_C.draft,flexShrink:0}}>
                          📋 PO · {po.status||"draft"}
                        </button>
                      )}
                      {(()=>{ const eta=poEtaInfo(po); return eta?<span style={{fontSize:10,fontWeight:700,borderRadius:5,padding:"2px 7px",flexShrink:0,background:ETA_BG[eta.level],color:ETA_COLOR[eta.level]}}>{eta.label}</span>:null; })()}
                    </div>
                  );
                })}
                {/* POs not linked to a request (edge case) */}
                {wsPurchaseOrders.filter(po=>!jobReqs.some(r=>
                  (r.supplier_id&&String(po.supplier_id)===String(r.supplier_id))||(r.supplier_name===po.supplier_name)
                )).map(po=>(
                  <div key={po.id} style={{display:"flex",alignItems:"center",gap:8,fontSize:12}}>
                    <span style={{flex:1,fontWeight:600}}>{po.supplier_name}</span>
                    <button onClick={()=>onViewPO?.(po.id)}
                      style={{fontSize:10,fontWeight:700,borderRadius:5,padding:"2px 8px",border:"none",cursor:"pointer",background:PO_BG[po.status]||PO_BG.draft,color:PO_C[po.status]||PO_C.draft}}>
                      📋 PO · {po.status||"draft"}
                    </button>
                    {(()=>{ const eta=poEtaInfo(po); return eta?<span style={{fontSize:10,fontWeight:700,borderRadius:5,padding:"2px 7px",background:ETA_BG[eta.level],color:ETA_COLOR[eta.level]}}>{eta.label}</span>:null; })()}
                  </div>
                ))}
              </div>
            );
          })()}
          {/* ── Labour quotes: mechanic / painter replies to the job card link — replied or still waiting ── */}
          {wsRole!=="mechanic"&&(sends.length>0||replies.length>0)&&(()=>{
            const norm=x=>(x||"").trim().toLowerCase();
            const people=new Map();
            sends.forEach(sd=>{ const k=norm(sd.name); if(k&&!people.has(k)) people.set(k,{name:sd.name,role:sd.role,sentAt:sd.sent_at,reply:null}); });
            replies.forEach(rp=>{
              const k=norm(rp.mechanic_name); if(!k) return;
              const p=people.get(k)||{name:rp.mechanic_name,role:rp.role,sentAt:null,reply:null};
              const afterSend=!p.sentAt||new Date(rp.created_at)>=new Date(p.sentAt)-60000;
              if(afterSend&&(!p.reply||new Date(rp.created_at)>new Date(p.reply.created_at))) p.reply=rp;
              people.set(k,p);
            });
            const rows=[...people.values()];
            return (
              <div style={{borderTop:"1px solid var(--border)",padding:"8px 16px",display:"flex",flexDirection:"column",gap:5}}>
                <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",marginBottom:2}}>Labour quotes · mechanic / painter</div>
                {rows.map(p=>(
                  <div key={norm(p.name)} style={{display:"flex",alignItems:"center",gap:8,fontSize:12}}>
                    <span style={{flex:1,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name} <span style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase"}}>{p.role==="painter"?"Painter":p.role==="other"?"":"Mechanic"}</span></span>
                    <button onClick={()=>setPayFor({name:p.name,role:p.role,phone:(sends.find(sd=>norm(sd.name)===norm(p.name))||{}).phone||""})} title="Payment and balance for this person"
                      style={{fontSize:10,fontWeight:700,color:"var(--accent)",background:"rgba(255,122,46,.1)",border:"1px solid rgba(255,122,46,.35)",borderRadius:5,padding:"2px 8px",flexShrink:0,cursor:"pointer"}}>💼 Payment &amp; balance</button>
                    {p.reply
                      ? (()=>{
                          const d=p.reply.decision;
                          const col=d==="rejected"?"var(--red)":d==="accepted"?"var(--green)":"var(--accent)";
                          const bg=d==="rejected"?"rgba(248,113,113,.12)":d==="accepted"?"rgba(52,211,153,.1)":"rgba(255,122,46,.12)";
                          return <button onClick={()=>{setShowReplies(true);loadReplies();}} title="Open the reply to accept, reject or let him change it"
                            style={{fontSize:10,fontWeight:700,color:col,background:bg,borderRadius:5,padding:"2px 8px",flexShrink:0,border:"none",cursor:"pointer"}}>
                            {d==="accepted"?`✅ Accepted · ${fmtAmt(p.reply.total??0)}`:d==="rejected"?"❌ Rejected · waiting for new price":`💬 Replied · ${fmtAmt(p.reply.total??0)} · Accept / Reject`}
                          </button>;
                        })()
                      : <span style={{fontSize:10,fontWeight:600,color:"var(--text3)",background:"var(--surface3)",borderRadius:5,padding:"2px 7px",flexShrink:0}}>
                          ⏳ Waiting{p.sentAt?` · sent ${fmtDT(p.sentAt)}`:""}
                        </span>}
                  </div>
                ))}
              </div>
            );
          })()}
          <div style={{padding:"12px 16px",borderTop:"1px solid var(--border)"}}>
            <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".07em",marginBottom:8}}>Actions</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(148px,1fr))",gap:8}}>
              {wsProfile?.linked_branch_id&&job.vehicle_make&&onGoToSpareShop&&(()=>{
                const mv=vehicles.find(v=>(v.code===job.vehicle_model||v.model===job.vehicle_model)&&normMake(v.make)===normMake(job.vehicle_make));
                const displayCode=mv?.code||job.vehicle_model||"";
                const shopMake=job.vehicle_make;
                const shopModel=mv?.model||job.vehicle_model||"";
                return(
                  <button onClick={()=>onGoToSpareShop(shopMake,shopModel,mv?.code||"",job.vin||"",job.engine_no||"",job.vehicle_reg||"",job.id,`${[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")}${job.vehicle_reg?` · ${job.vehicle_reg}`:""}`.trim()||job.id,job.customer_name||"")} style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"9px 12px",borderRadius:10,border:"1px solid rgba(96,165,250,.3)",background:"rgba(96,165,250,.08)",color:"var(--blue)",fontWeight:700,fontSize:12,cursor:"pointer",whiteSpace:"nowrap"}}>
                    🏪 {job.vehicle_make}{displayCode?` · ${displayCode}`:""}
                  </button>
                );
              })()}
              {wsProfile?.linked_branch_id&&wsProfile.linked_branch_id!==mainBranchId&&onSaveWsShopRequest&&(()=>{
                const pending=localShopRequests.filter(r=>r.status==="pending");
                const replied=localShopRequests.filter(r=>r.status==="replied");
                const ordered=localShopRequests.filter(r=>r.status==="ordered");
                const statusIcon=ordered.length>0?"🛒":replied.length>0?"✅":pending.length>0?"⏳":"";
                const col=ordered.length>0?"#16a34a":replied.length>0?"#34d399":"var(--green)";
                const bg=ordered.length>0?"rgba(22,163,74,.12)":replied.length>0?"rgba(52,211,153,.1)":"rgba(52,211,153,.07)";
                const bc=ordered.length>0?"rgba(22,163,74,.35)":"rgba(52,211,153,.3)";
                return (
                  <button onClick={()=>setWsShopReqModal(true)} style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"9px 12px",borderRadius:10,border:`1px solid ${bc}`,background:bg,color:col,fontWeight:700,fontSize:12,cursor:"pointer"}}>
                    📦 Shop Request {statusIcon}
                  </button>
                );
              })()}
              <button onClick={()=>setSupplierModal(true)} style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"9px 12px",borderRadius:10,border:"1px solid rgba(37,211,102,.3)",background:"rgba(37,211,102,.08)",color:"#25D366",fontWeight:700,fontSize:12,cursor:"pointer"}}>
                📤 {t.wsqtSendQuote}
              </button>
              {wsRole!=="mechanic"&&items.length>0&&(
                <button onClick={()=>askGeminiToCheckQuote({job,rows:items,total:items.reduce((n,i)=>n+(+i.total||0),0),discount:0,settings})} title="Copy these job parts as a question and open Gemini to check for overcharge or missing items" style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"9px 12px",borderRadius:10,border:"1px solid rgba(66,133,244,.35)",background:"rgba(66,133,244,.08)",color:"#4285f4",fontWeight:700,fontSize:12,cursor:"pointer"}}>
                  🤖 Check with Gemini
                </button>
              )}
              {/* Seeing what a supplier quoted back, and placing the order against it, are
                  both money-sensitive — kept out of the mechanic tier same as the customer
                  quote/invoice screens elsewhere in this file. Sending the initial parts
                  request above stays open to mechanics since it never shows a price. */}
              {wsRole!=="mechanic"&&wsSupplierRequests.filter(r=>r.job_id===job.id).length>0&&(
                <button onClick={()=>setReturnQuoteOpen(true)} style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"9px 12px",borderRadius:10,border:"1px solid rgba(56,189,248,.3)",background:"rgba(56,189,248,.08)",color:"#38bdf8",fontWeight:700,fontSize:12,cursor:"pointer"}}>
                  ↩️ {t.wsqtReturnQuote}
                </button>
              )}
              {wsRole!=="mechanic"&&(wsSupplierQuotes.filter(q=>q.job_id===job.id).length>0||sqReplies.filter(r=>wsSupplierRequests.some(req=>req.id===r.request_id&&req.job_id===job.id)).length>0)&&(
                <button onClick={()=>setCreatePoOpen(true)} style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"9px 12px",borderRadius:10,border:"1px solid rgba(255,154,92,.3)",background:"rgba(255,154,92,.1)",color:"var(--accent)",fontWeight:700,fontSize:12,cursor:"pointer"}}>
                  📦 {t.wsqtCreateOrder}
                </button>
              )}
            </div>
          </div>
          </div>{/* end items-body */}
        </div>{/* end outer card */}
          </>);
        })()}
        {/* Quote selector — only shown once a job has more than one saved quotation */}
        {quotes.length>1&&(
          <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginBottom:8}}>
            {quotes.map((q,qi)=>(
              <button key={q.id} onClick={()=>setActiveQuoteId(q.id)}
                style={{fontSize:11,fontWeight:700,padding:"5px 10px",borderRadius:8,cursor:"pointer",
                  border:`1px solid ${q.id===quote?.id?"var(--accent)":"var(--border)"}`,
                  background:q.id===quote?.id?"rgba(255,154,92,.15)":"var(--surface2)",
                  color:q.id===quote?.id?"var(--accent)":"var(--text3)"}}>
                📝 Quote {qi+1} · {q.status.charAt(0).toUpperCase()+q.status.slice(1)}
              </button>
            ))}
            {!wsLocked&&<button onClick={()=>{setCreatingNewQuote(true);setQuoteModal(true);}}
              style={{fontSize:11,fontWeight:700,padding:"5px 10px",borderRadius:8,cursor:"pointer",border:"1px dashed var(--border)",background:"transparent",color:"var(--text3)"}}>
              + New Quote
            </button>}
          </div>
        )}
        {/* Quote */}
        {quote ? (()=>{
          // Only send/print the items actually selected for this quote, not every item on the job.
          const quoteSendItems = quote.selected_item_ids
            ? (()=>{ try{ const ids=new Set(JSON.parse(quote.selected_item_ids)); const f=items.filter(i=>ids.has(i.id)); return f.length>0?f:items; }catch{ return items; } })()
            : items;
          // Sending (WA / email / approval link) moves a draft quotation to "sent" automatically;
          // it can also be set by hand. Never downgrades accepted/declined/converted quotes.
          const markQuoteSent = () => { if(!wsLocked&&onSaveQuote&&quote.status==="draft") onSaveQuote({...quote,status:"sent"}); };
          // Extend validity: +7 days from the current valid-until, or from today if already past/unset.
          const extendQuote = () => {
            const cur=quote.valid_until?String(quote.valid_until).slice(0,10):"";
            const base=cur&&cur>todayYmd()?cur:todayYmd();
            onSaveQuote({...quote,valid_until:addDaysYmd(base,7)});
          };
          const qExpiry = quoteExpiry(quote);
          return (
        <div className="card" style={{padding:14,marginBottom:14,borderLeft:`3px solid ${
          quote.status==="accepted"?"var(--green)":quote.status==="declined"?"var(--red)":quote.status==="converted"?"var(--text3)":"var(--blue)"}`}}>
          {/* Header */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:8,marginBottom:10}}>
            <div>
              <div style={{fontWeight:700,fontSize:14}}>📝 {t.wsqtQuotation} <code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{quote.id}</code></div>
              <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>
                {quote.quote_date}{quote.valid_until&&` · ${t.wsqtValidUntil} ${quote.valid_until}`}
              </div>
              <div style={{fontSize:13,fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",marginTop:3}}>{fmtAmt(quote.total)}</div>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:6}}>
              {onRefresh&&quote.confirm_status==="pending"&&(
                <button className="btn btn-ghost btn-sm" disabled={quoteRefreshing}
                  onClick={async()=>{ setQuoteRefreshing(true); try{await onRefresh();}finally{setQuoteRefreshing(false);} }}
                  style={{padding:"4px 8px",minWidth:28}} title="Check for customer's approval response">
                  <span style={{display:"inline-block",animation:quoteRefreshing?"spin 0.8s linear infinite":"none",fontSize:14,lineHeight:1}}>🔄</span>
                </button>
              )}
              {qExpiry&&<span className="badge" style={{background:qExpiry.bg,color:qExpiry.color,fontSize:12,padding:"4px 10px",fontWeight:700}}>{qExpiry.label}</span>}
              <span className="badge" style={{
                background:quote.status==="accepted"?"rgba(52,211,153,.15)":quote.status==="declined"?"rgba(248,113,113,.15)":quote.status==="converted"?"rgba(100,116,139,.15)":"rgba(96,165,250,.15)",
                color:quote.status==="accepted"?"var(--green)":quote.status==="declined"?"var(--red)":quote.status==="converted"?"var(--text3)":"var(--blue)",
                fontSize:12,padding:"4px 10px"
              }}>
                {quote.status==="accepted"?"✅ "+t.wsqtAccepted:quote.status==="declined"?"❌ "+t.wsqtDeclined:quote.status==="converted"?"📄 "+t.wsqtConverted:"📤 "+quote.status.charAt(0).toUpperCase()+quote.status.slice(1)}
              </span>
            </div>
          </div>
          {/* Customer confirm status */}
          {quote.confirm_status&&quote.confirm_status!=="pending"&&(
            <div style={{marginBottom:10,padding:"8px 12px",borderRadius:8,
              background:quote.confirm_status==="confirmed"?"rgba(52,211,153,.12)":"rgba(248,113,113,.12)",
              border:`1px solid ${quote.confirm_status==="confirmed"?"rgba(52,211,153,.3)":"rgba(248,113,113,.3)"}`,
              display:"flex",alignItems:"center",gap:8}}>
              <span style={{fontSize:18}}>{quote.confirm_status==="confirmed"?"✅":"❌"}</span>
              <div>
                <div style={{fontWeight:700,fontSize:13,color:quote.confirm_status==="confirmed"?"var(--green)":"var(--red)"}}>
                  {quote.confirm_status==="confirmed"?t.wsqtCustApproved:t.wsqtCustDeclined}
                </div>
                {quote.confirmed_at&&<div style={{fontSize:11,color:"var(--text3)",marginTop:1}}>{new Date(quote.confirmed_at).toLocaleString()}</div>}
                {quote.customer_note&&<div style={{fontSize:12,color:"var(--text2)",marginTop:3}}>💬 "{quote.customer_note}"</div>}
                {quote.deposit_proof_url&&(
                  <a href={quote.deposit_proof_url} target="_blank" rel="noreferrer" style={{display:"inline-block",fontSize:12,color:"var(--blue)",marginTop:3,fontWeight:600}}>
                    📎 View deposit proof of payment
                  </a>
                )}
              </div>
            </div>
          )}
          {quote.confirm_status==="pending"&&(
            <div style={{marginBottom:10,padding:"8px 12px",borderRadius:8,background:"rgba(251,191,36,.1)",border:"1px solid rgba(251,191,36,.3)",fontSize:12,color:"var(--yellow)"}}>
              ⏳ {t.wsqtAwaitingResponse}
            </div>
          )}
          {/* Deposit already received from the customer (carried onto the invoice when the quote is converted) */}
          {(+quote.deposit_paid||0)>0&&(
            <div style={{marginBottom:10,padding:"8px 12px",borderRadius:8,background:"rgba(52,211,153,.12)",border:"1px solid rgba(52,211,153,.3)",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
              <span style={{fontSize:18}}>💰</span>
              <div style={{flex:1,minWidth:140}}>
                <div style={{fontWeight:700,fontSize:13,color:"var(--green)"}}>Deposit received: {fmtAmt(quote.deposit_paid)}</div>
                <div style={{fontSize:11,color:"var(--text3)",marginTop:1}}>
                  {[quote.deposit_method,quote.deposit_date&&String(quote.deposit_date).slice(0,10),quote.deposit_ref].filter(Boolean).join(" · ")}
                  {(+quote.total||0)>0&&<> · Balance due {fmtAmt(Math.max(0,(+quote.total||0)-(+quote.deposit_paid||0)))}</>}
                </div>
              </div>
              {!wsLocked&&quote.status!=="converted"&&<button className="btn btn-ghost btn-xs" onClick={()=>setDepositModal(true)}>✏️ Edit</button>}
            </div>
          )}
          {/* Parts list no longer matches this quotation */}
          {!invoice&&(()=>{
            const sy=quoteSync(quote,items);
            if(!sy||(!sy.changed&&!sy.notOn)) return null;
            const sent=quote.status==="sent"||quote.confirm_status==="pending"||quote.status==="accepted";
            return (
              <div style={{marginBottom:10,padding:"8px 12px",borderRadius:8,fontSize:12,
                background:sy.changed?"rgba(248,113,113,.12)":"rgba(251,191,36,.1)",
                border:`1px solid ${sy.changed?"rgba(248,113,113,.4)":"rgba(251,191,36,.3)"}`,
                color:sy.changed?"var(--red)":"var(--yellow)"}}>
                <div style={{fontWeight:700}}>{sy.changed?"⚠️ Parts changed since this quotation was made":"ℹ️ Some job parts are not on this quotation"}</div>
                <div style={{marginTop:3,color:"var(--text2)"}}>
                  {sy.changed&&<>Quotation {fmtAmt(sy.quoteSub)} → parts list now {fmtAmt(sy.nowSub)}{sy.removed>0?` · ${sy.removed} removed part${sy.removed!==1?"s":""}`:""}. </>}
                  {sy.notOn>0&&<>{sy.notOn} job row{sy.notOn!==1?"s are":" is"} not on it. </>}
                  {sent&&sy.changed&&<strong>The customer may already have the old version — update and resend.</strong>}
                </div>
                {!wsLocked&&quote.status!=="converted"&&(
                  <button className="btn btn-ghost btn-xs" style={{marginTop:6}} onClick={()=>{setCreatingNewQuote(false);setQuoteModal(true);}}>✏️ Review &amp; update quotation</button>
                )}
              </div>
            );
          })()}
          {/* Invoice exists warning */}
          {invoice&&(
            <div style={{background:"rgba(251,191,36,.15)",border:"1px solid rgba(251,191,36,.5)",borderRadius:6,padding:"7px 12px",marginBottom:10,fontSize:12,display:"flex",alignItems:"center",gap:6}}>
              <span>⚠️</span>
              <span>Invoice <strong>{invoice.id}</strong> already exists for this job — status: <strong>{invoice.status}</strong>.</span>
            </div>
          )}
          {viewPick&&(
            <Overlay onClose={()=>setViewPick(null)}>
              <div style={{maxWidth:420,width:"100%"}}>
                <MHead title="🧾 How should the customer see prices?" onClose={()=>setViewPick(null)}/>
                {(()=>{
                  const opt=(key,val,title,sub,disabled)=>{const on=pickView[key]===val; return <button key={val} type="button" disabled={disabled} onClick={()=>setPickView(p=>({...p,[key]:val}))}
                    style={{display:"block",width:"100%",textAlign:"left",padding:"10px 12px",marginBottom:6,borderRadius:10,border:`2px solid ${on?"var(--accent)":"var(--border)"}`,background:on?"var(--surface2)":"transparent",color:"var(--text)",cursor:disabled?"not-allowed":"pointer",opacity:disabled?.4:1,fontFamily:"inherit"}}>
                    <div style={{fontWeight:700,fontSize:14}}>{on?"● ":"○ "}{title}</div><div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{sub}</div></button>;};
                  return <>
                    <div style={{fontSize:11,fontWeight:800,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",margin:"4px 0 6px"}}>Parts</div>
                    {opt("parts","detail","Every line with price","Full breakdown")}
                    {opt("parts","group","Total per group only","One price per work group (e.g. Engine R22,760)")}
                    {opt("parts","total","Grand total only","One price for the whole job")}
                    <div style={{fontSize:11,fontWeight:800,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",margin:"12px 0 6px"}}>Labour</div>
                    {opt("labour","show","Show each labour price","Labour lines with their own prices")}
                    {opt("labour","single","Labour as one total","One Labour line, items listed without prices")}
                    {opt("labour","hide","Hide labour price","Included inside the group / grand total",pickView.parts==="detail")}
                    <div style={{display:"flex",gap:8,marginTop:12}}>
                      <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setViewPick(null)}>Cancel</button>
                      <button className="btn btn-primary" style={{flex:2}} onClick={()=>{
                        const v={...pickView}; if(v.parts==="detail"&&v.labour==="hide") v.labour="show";
                        try{localStorage.setItem("ws_quote_view",JSON.stringify(v));}catch{}
                        const cb=viewPick; setViewPick(null); cb(v);
                      }}>Continue</button>
                    </div>
                  </>;
                })()}
              </div>
            </Overlay>
          )}
          {/* Actions */}
          <div style={{display:"flex",gap:6,flexWrap:"wrap",borderTop:"1px solid var(--border)",paddingTop:10}}>
            <button className="btn btn-ghost btn-sm" onClick={()=>askQuoteView(view=>printWorkshopQuote(job,items,quote,settings,vehiclePhotos,false,vehicles,parts,view))}>🖨️ {t.wsqtPrintPdf}</button>
            {/* Copies a ready-made question to the clipboard and opens Gemini; the user pastes it themselves. */}
            <button className="btn btn-ghost btn-sm" title="Copy this quotation as a question and open Gemini to check for overcharge or missing items" onClick={()=>askGeminiToCheckQuote({job,rows:quoteSendItems,total:quote.total,discount:quote.discount_amount,settings})}>🤖 Check with Gemini</button>
            {/* Send Customer Quotation — prominent green button */}
            {(quote.quote_phone||job.customer_phone||quote.quote_email||job.customer_email)&&quote.status!=="converted"&&(
              <button className="btn btn-sm" style={{background:"#0f766e",color:"#fff",border:"none",fontWeight:700,flex:1,minWidth:160}}
                onClick={()=>askQuoteView(view=>{
                  const phone=quote.quote_phone||job.customer_phone||"";
                  const email=quote.quote_email||job.customer_email||"";
                  const name=quote.quote_customer||job.customer_name||"";
                  const C=curSym(settings.currency||getSettings().currency);
                  const fmt=v=>`${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
                  const lines=quoteViewText(quoteSendItems,view,fmt);
                  if(phone){
                    const msg=`📋 *Parts Quotation ${quote.id}*\n──────────────────\n`+
                      `👤 ${name}\n🚗 ${job.vehicle_reg||""}${job.vehicle_make?` — ${job.vehicle_make} ${job.vehicle_model||""}`:""}\n`+
                      `📅 Date: ${quote.quote_date}${quote.valid_until?`\n⏳ Valid Until: ${quote.valid_until}`:""}\n\n`+
                      `*Parts:*\n${lines}\n\n${+quote.discount_amount>0?`🏷️ Discount: -${fmt(quote.discount_amount)}\n`:""}💰 *Total: ${fmt(quote.total)}*\n${(+quote.deposit_paid||0)>0?`✅ Deposit paid: -${fmt(quote.deposit_paid)}\n💳 *Balance due: ${fmt(Math.max(0,(+quote.total||0)-(+quote.deposit_paid||0)))}*\n`:""}\n`+
                      `Please confirm to proceed.\n\n${settings.shop_name||"Workshop"}${settings.phone?`\n📞 ${settings.phone}`:""}`;
                    window.open(waLink(phone,msg),"_blank");
                    markQuoteSent();
                  } else if(email){
                    markQuoteSent();
                    const subj=`Parts Quotation ${quote.id} — ${name}`;
                    const body=`Dear ${name},\n\nPlease find your parts quotation below.\n\n`+
                      `Quotation: ${quote.id}\nDate: ${quote.quote_date}${quote.valid_until?`\nValid Until: ${quote.valid_until}`:""}\n`+
                      `Vehicle: ${job.vehicle_reg||""}\n\nParts:\n${lines}\n\n${+quote.discount_amount>0?`Discount: -${fmt(quote.discount_amount)}\n`:""}Total: ${fmt(quote.total)}\n${(+quote.deposit_paid||0)>0?`Deposit paid: -${fmt(quote.deposit_paid)}\nBalance due: ${fmt(Math.max(0,(+quote.total||0)-(+quote.deposit_paid||0)))}\n`:""}\nPlease confirm to proceed.\n\n${settings.shop_name||"Workshop"}`;
                    window.location.href=`mailto:${email}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`;
                  }
                })}>📤 Send Customer Quotation</button>
            )}
            {quote.status!=="converted"&&onSendQuoteForApproval&&(
              <button className="btn btn-sm" style={{background:"rgba(37,211,102,.12)",color:"#25D366",border:"1px solid rgba(37,211,102,.3)"}}
                onClick={()=>askQuoteView(view=>{setApprovalView(view);setApprovalModal(true);})}>
                🔗 {t.wsqtSendApproval}
              </button>
            )}
            {(quote.quote_phone||job.customer_phone)&&(
              <button className="btn btn-ghost btn-sm" style={{color:"#25D366"}} onClick={()=>askQuoteView(view=>{
                const phone=quote.quote_phone||job.customer_phone||"";
                const name=quote.quote_customer||job.customer_name||"";
                const C=curSym(settings.currency||getSettings().currency);
                const fmt=v=>`${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
                const lines=quoteViewText(quoteSendItems,view,fmt);
                const msg=`📝 *Workshop Quotation ${quote.id}*\n──────────────────\n`+
                  `👤 ${name}\n🚗 ${job.vehicle_reg||""}${job.vehicle_make?` — ${job.vehicle_make} ${job.vehicle_model||""}`:""}\n`+
                  `📅 Date: ${quote.quote_date}${quote.valid_until?`\n⏳ Valid Until: ${quote.valid_until}`:""}\n\n`+
                  `*Items:*\n${lines}\n\n${+quote.discount_amount>0?`🏷️ Discount: -${fmt(quote.discount_amount)}\n`:""}💰 *Total: ${fmt(quote.total)}*\n${(+quote.deposit_paid||0)>0?`✅ Deposit paid: -${fmt(quote.deposit_paid)}\n💳 *Balance due: ${fmt(Math.max(0,(+quote.total||0)-(+quote.deposit_paid||0)))}*\n`:""}\n`+
                  `Please confirm to proceed.\n\n${settings.shop_name||"Workshop"}${settings.phone?`\n📞 ${settings.phone}`:""}`;
                window.open(waLink(phone,msg),"_blank");
                markQuoteSent();
              })}>💬 WA</button>
            )}
            {(quote.quote_email||job.customer_email)&&(
              <button className="btn btn-ghost btn-sm" style={{color:"var(--blue)"}} onClick={()=>askQuoteView(view=>{
                const email=quote.quote_email||job.customer_email||"";
                const name=quote.quote_customer||job.customer_name||"";
                const C=curSym(settings.currency||getSettings().currency);
                const fmt=v=>`${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
                const lines=quoteViewText(quoteSendItems,view,fmt,"-");
                const subj=`Workshop Quotation ${quote.id} — ${name}`;
                const body=`Dear ${name},\n\nPlease find your workshop quotation below.\n\n`+
                  `Quotation: ${quote.id}\nDate: ${quote.quote_date}${quote.valid_until?`\nValid Until: ${quote.valid_until}`:""}\n`+
                  `Vehicle: ${job.vehicle_reg||""}${job.vehicle_make?` — ${job.vehicle_make} ${job.vehicle_model||""}`:""}\n\n`+
                  `Items:\n${lines}\n\n${+quote.discount_amount>0?`Discount: -${fmt(quote.discount_amount)}\n`:""}Total: ${fmt(quote.total)}\n${(+quote.deposit_paid||0)>0?`Deposit paid: -${fmt(quote.deposit_paid)}\nBalance due: ${fmt(Math.max(0,(+quote.total||0)-(+quote.deposit_paid||0)))}\n`:""}\nPlease confirm to proceed.\n\n`+
                  `${settings.shop_name||"Workshop"}${settings.phone?`\nPhone: ${settings.phone}`:""}`;
                markQuoteSent();
                window.location.href=`mailto:${email}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`;
              })}>✉️ Email</button>
            )}
            {!wsLocked&&(quote.status==="draft"||quote.status==="sent")&&(
              <button className="btn btn-ghost btn-xs"
                onClick={()=>onSaveQuote({...quote,status:quote.status==="draft"?"sent":"draft"})}>
                {quote.status==="draft"?"📨 Mark as Sent":"↩ Mark as Draft"}
              </button>
            )}
            {!wsLocked&&(quote.status==="draft"||quote.status==="sent")&&(
              <button className="btn btn-ghost btn-xs" style={qExpiry?{borderColor:qExpiry.color,color:qExpiry.color}:undefined}
                onClick={extendQuote} title="Add 7 days to the valid-until date (from today if already expired)">⏳ Extend +7 days</button>
            )}
            {!wsLocked&&quote.status!=="converted"&&quote.status!=="declined"&&(
              <button className={`btn btn-xs ${quote.status==="accepted"?"btn-ghost":"btn-success"}`}
                onClick={()=>onSaveQuote({...quote,status:quote.status==="accepted"?"sent":"accepted"})}>
                {quote.status==="accepted"?"↩ "+t.wsqtUnaccept:"✅ "+t.wsqtMarkAccepted}
              </button>
            )}
            {!wsLocked&&quote.status!=="converted"&&!((+quote.deposit_paid||0)>0)&&(
              <button className="btn btn-success btn-xs" onClick={()=>setDepositModal(true)} title="Customer already paid a deposit for this job">💰 Record deposit</button>
            )}
            {!wsLocked&&quote.status!=="converted"&&(
              <button className="btn btn-ghost btn-xs" onClick={()=>{setCreatingNewQuote(false);setQuoteModal(true);}}>✏️ Edit</button>
            )}
            {!wsLocked&&quotes.length===1&&(
              <button className="btn btn-ghost btn-xs" onClick={()=>{setCreatingNewQuote(true);setQuoteModal(true);}}>➕ New Quote</button>
            )}
            {!wsLocked&&!invoice&&quote.status==="accepted"&&(
              <button className="btn btn-primary btn-sm" onClick={()=>{ setQuoteSrcForInv(quote); setCreatingInv(true); }}>🧾 {t.wsqtConvertInv}</button>
            )}
            {!wsLocked&&<button className="btn btn-ghost btn-xs" style={{color:"var(--red)",marginLeft:"auto"}}
              onClick={()=>setDeletingQuote(true)}>🗑️</button>}
          </div>
        </div>
          );})() : (
        !wsLocked&&<div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:14}}>
          {quoteItems.length>0&&(
            <div style={{background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.35)",borderRadius:6,padding:"9px 12px",fontSize:12,display:"flex",gap:8}}>
              <span style={{flexShrink:0}}>👓</span>
              <span>Before creating the quote, double-check <strong>quantities</strong> and that nothing's missing — commonly forgotten: <strong>brake pads</strong>, <strong>spark plugs</strong>, <strong>headlamp bulb/globe</strong>.</span>
            </div>
          )}
          {quoteItems.length>0&&!quoteItems.some(i=>i.type==="labour")&&(
            <div style={{background:"rgba(251,191,36,.15)",border:"1px solid rgba(251,191,36,.5)",borderRadius:6,padding:"7px 12px",fontSize:12,display:"flex",alignItems:"center",gap:6}}>
              <span>⚠️</span>
              <span>No labour or service fee added yet — did you forget to add one?</span>
            </div>
          )}
          <button className="btn btn-ghost" style={{width:"100%",padding:12,fontSize:14,fontWeight:600,border:"2px dashed var(--border)"}}
            onClick={()=>setQuoteModal(true)}>
            📝 Create Quotation for Customer
          </button>
          {items.length>0&&!invoice&&(
            <button className="btn btn-success" style={{width:"100%",padding:11,fontSize:14,fontWeight:700}}
              onClick={()=>{ onSaveJob({...job,status:"Done"}); setCreatingInv(true); }}>
              ⚡ Quick Invoice (skip quote)
            </button>
          )}
        </div>
      )}
      {quote&&(
        <div style={{marginTop:8,display:"flex",flexDirection:"column",gap:8}}>
          {/* Step 1 — Done */}
          {!wsLocked&&!["Done","Delivered"].includes(job.status)&&(
            <button className="btn btn-success" style={{width:"100%",padding:11,fontSize:14,fontWeight:700}}
              onClick={()=>onSaveJob({...job,status:"Done"})}>
              ✅ Mark Job as Done
            </button>
          )}
          {/* Step 2 — Create Invoice (job done, no invoice yet) */}
          {!wsLocked&&["Done","Delivered"].includes(job.status)&&!invoice&&(
            <button className="btn btn-primary" style={{width:"100%",padding:11,fontSize:14,fontWeight:700}}
              onClick={()=>{ setQuoteSrcForInv(quote); setCreatingInv(true); }}>
              🧾 Create Invoice
            </button>
          )}
          {/* Step 3 — Payment (invoice exists and not fully paid) */}
          {!wsLocked&&invoice&&invoice.status!=="paid"&&(
            <button className="btn btn-success" style={{width:"100%",padding:11,fontSize:14,fontWeight:700}}
              onClick={()=>setPaymentModal(true)}>
              💳 Record Payment
            </button>
          )}
          {invoice&&invoice.status==="paid"&&(
            <div style={{textAlign:"center",padding:"10px",background:"rgba(52,211,153,.1)",border:"1px solid rgba(52,211,153,.3)",borderRadius:8,fontSize:13,fontWeight:700,color:"var(--green)"}}>
              ✅ Fully Paid
            </div>
          )}
        </div>
      )}
      </>)}
      {/* ── invoice content ── */}
      {quotePopupTab==="invoice"&&(<>
      {invoice ? (
        <div className="card" style={{padding:14,borderLeft:`3px solid ${invoice.status==="paid"?"var(--green)":invoice.status==="partial"?"var(--yellow)":"var(--red)"}`}}>
          {/* Header row */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:8,marginBottom:10}}>
            <div>
              <div style={{fontWeight:700,fontSize:14}}>🧾 Invoice <code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{invoice.id}</code></div>
              <div style={{fontSize:12,color:"var(--text3)",marginTop:2}}>{invoice.invoice_date}{invoice.due_date&&` · Due ${invoice.due_date}`}</div>
              <div style={{fontSize:13,fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",marginTop:3}}>{fmtAmt(invoice.total)}</div>
              {(+invoice.paid_amount||0)>0&&(
                <div style={{fontSize:12,marginTop:2}}>
                  <span style={{color:"var(--green)"}}>Paid: {fmtAmt(invoice.paid_amount)}</span>
                  <span style={{color:"var(--text3)",marginLeft:8}}>Balance: {fmtAmt((+invoice.total||0)-(+invoice.paid_amount||0))}</span>
                </div>
              )}
            </div>
            <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:6}}>
              <span className="badge" style={{
                background:invoice.status==="paid"?"rgba(52,211,153,.15)":invoice.status==="partial"?"rgba(251,191,36,.15)":"rgba(248,113,113,.15)",
                color:invoice.status==="paid"?"var(--green)":invoice.status==="partial"?"var(--yellow)":"var(--red)",
                fontSize:12,padding:"4px 10px"
              }}>
                {invoice.status==="paid"?"✅ Paid":invoice.status==="partial"?"💛 Partial":"⏳ Unpaid"}
              </span>
            </div>
          </div>

          {/* Itemized preview — what's actually on this invoice, read-only */}
          {items.length>0&&(()=>{
            const invPartItems=items.filter(i=>i.type!=="labour");
            const invLabourItems=items.filter(i=>i.type==="labour");
            const invPartTotal=invPartItems.reduce((s,i)=>s+(+i.total||0),0);
            const invLabourTotal=invLabourItems.reduce((s,i)=>s+(+i.total||0),0);
            const row=(i)=>(
              <div key={i.id} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"6px 12px",fontSize:12.5,borderBottom:"1px solid var(--border2)"}}>
                <span style={{flex:1,color:"var(--text2)"}}>{descOverrides[i.id]??i.description} <span style={{color:"var(--text3)"}}>×{i.qty}</span></span>
                <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,color:"var(--text)",flexShrink:0}}>{fmtAmt(i.total)}</span>
              </div>
            );
            return (
              <div style={{marginBottom:12,borderRadius:8,overflow:"hidden",border:"1px solid var(--border)"}}>
                <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",padding:"6px 12px",background:"var(--surface2)"}}>Invoice Preview</div>
                {invPartItems.map(row)}
                {invPartItems.length>0&&<div style={{display:"flex",justifyContent:"space-between",padding:"5px 12px",background:"rgba(96,165,250,.06)",fontSize:11,fontWeight:700,color:"var(--blue)"}}><span>Parts subtotal</span><span style={{fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(invPartTotal)}</span></div>}
                {invLabourItems.map(row)}
                {invLabourItems.length>0&&<div style={{display:"flex",justifyContent:"space-between",padding:"5px 12px",background:"rgba(52,211,153,.06)",fontSize:11,fontWeight:700,color:"var(--green)"}}><span>Labour subtotal</span><span style={{fontFamily:"Rajdhani,sans-serif"}}>{fmtAmt(invLabourTotal)}</span></div>}
                <div style={{display:"flex",justifyContent:"space-between",padding:"7px 12px",background:"var(--surface2)",fontSize:13,fontWeight:800}}><span>Total</span><span style={{fontFamily:"Rajdhani,sans-serif",color:"var(--accent)"}}>{fmtAmt(invoice.total)}</span></div>
              </div>
            );
          })()}

          {/* Action buttons */}
          <div style={{display:"flex",gap:6,flexWrap:"wrap",borderTop:"1px solid var(--border)",paddingTop:10}}>
            <button className="btn btn-ghost btn-sm" onClick={()=>setStatementModal(true)}>📋 Statement</button>
            {!wsLocked&&invoice.status!=="paid"&&(
              <button className="btn btn-success btn-sm" onClick={()=>setPaymentModal(true)}>💳 Payment</button>
            )}
            {!wsLocked&&<button className="btn btn-ghost btn-sm" onClick={()=>setEditingInv(true)}>✏️ Edit</button>}
            <button className="btn btn-ghost btn-sm" onClick={()=>printWorkshopInvoice(job,items,invoice,settings,vehiclePhotos,vehicles)}>🖨️ Print</button>
            {(invoice.inv_phone||job.customer_phone)&&(
              <button className="btn btn-ghost btn-sm" style={{color:"#25D366"}} onClick={()=>{
                const phone=invoice.inv_phone||job.customer_phone||"";
                const name=invoice.invoice_customer||job.customer_name||"";
                const C=curSym(settings.currency||getSettings().currency);
                const fmt=v=>`${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
                const itemLines=items.map(i=>`  • ${i.description} x${i.qty} = ${fmt(i.total)}`).join("\n");
                const balance=(+invoice.total||0)-(+invoice.paid_amount||0);
                const msg=`🔧 *Workshop Invoice ${invoice.id}*\n──────────────────\n`+
                  `👤 ${name}\n🚗 ${job.vehicle_reg||""}${job.vehicle_make?` — ${job.vehicle_make} ${job.vehicle_model||""}`:""}\n`+
                  `📅 Date: ${invoice.invoice_date}\n\n*Items:*\n${itemLines}\n\n`+
                  `💰 *Total: ${fmt(invoice.total)}*\n`+
                  ((+invoice.paid_amount||0)>0?`✅ Paid: ${fmt(invoice.paid_amount)}\n⚠️ Balance: ${fmt(balance)}\n`:"")+
                  `Status: ${invoice.status==="paid"?"✅ PAID":invoice.status==="partial"?"💛 PARTIAL":"⏳ UNPAID"}\n\n`+
                  `${settings.shop_name||"Workshop"}${settings.phone?`\n📞 ${settings.phone}`:""}`;
                window.open(waLink(phone,msg),"_blank");
              }}>💬 WA</button>
            )}
            {(invoice.inv_email||job.customer_email)&&(
              <button className="btn btn-ghost btn-sm" style={{color:"var(--blue)"}} onClick={()=>{
                const email=invoice.inv_email||job.customer_email||"";
                const name=invoice.invoice_customer||job.customer_name||"";
                const C=curSym(settings.currency||getSettings().currency);
                const fmt=v=>`${C} ${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
                const itemLines=items.map(i=>`  - ${i.description} x${i.qty} = ${fmt(i.total)}`).join("\n");
                const subject=`Workshop Invoice ${invoice.id} — ${name}`;
                const body=`Dear ${name},\n\nPlease find your workshop invoice details below.\n\n`+
                  `Invoice: ${invoice.id}\nDate: ${invoice.invoice_date}\n`+
                  `Vehicle: ${job.vehicle_reg||""}${job.vehicle_make?` — ${job.vehicle_make} ${job.vehicle_model||""}`:""}\n\n`+
                  `Items:\n${itemLines}\n\nTotal: ${fmt(invoice.total)}\n${(+invoice.paid_amount||0)>0?`Paid: ${fmt(invoice.paid_amount)}\nBalance: ${fmt((+invoice.total||0)-(+invoice.paid_amount||0))}\n`:""}Status: ${invoice.status==="paid"?"PAID":(+invoice.paid_amount||0)>0?"PART PAID":"UNPAID"}\n\n`+
                  `${settings.shop_name||"Workshop"}${settings.phone?`\nPhone: ${settings.phone}`:""}${settings.email?`\nEmail: ${settings.email}`:""}`;
                window.location.href=`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
              }}>✉️ Email</button>
            )}
            {!wsLocked&&<button className="btn btn-ghost btn-sm" style={{color:"var(--red)",marginLeft:"auto"}}
              onClick={()=>setDeletingInv(true)}>🗑️ Delete</button>}
          </div>
        </div>
      ) : !wsLocked&&items.length>0&&wsRole!=="mechanic"&&(
        quote?.status==="converted"
          ? <div style={{background:"rgba(251,191,36,.12)",border:"1px solid rgba(251,191,36,.4)",borderRadius:8,padding:"12px 14px",marginBottom:4}}>
              <div style={{fontSize:13,fontWeight:600,marginBottom:6}}>⚠️ This quote was already converted to an invoice.</div>
              <div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>If you need a new invoice, confirm below — this will create a second invoice for this job.</div>
              <button className="btn btn-ghost" style={{width:"100%",fontSize:13}}
                onClick={()=>{ if(window.confirm("⚠️ A quote was already converted to an invoice for this job.\n\nCreate another invoice anyway?")) setCreatingInv(true); }}>
                🧾 Create Another Invoice
              </button>
            </div>
          : <button className="btn btn-primary" style={{width:"100%",padding:14,fontSize:15,fontWeight:700}}
              onClick={()=>setCreatingInv(true)}>
              🧾 Create Workshop Invoice
            </button>
      )}
      </>)}
          </div>
        </Overlay>
      )}

      {/* ══ PAYMENT popup ══ */}
      {payPopup&&wsRole!=="mechanic"&&(
        <Overlay onClose={()=>setPayPopup(false)}>
          <MHead title="💳 Payment" onClose={()=>setPayPopup(false)}/>
          <div style={{padding:16}}>
          {invoice ? (()=>{
            // Derive status from amounts — the stored status can go stale when the
            // invoice total is edited after a payment (e.g. "partial" with R0 balance).
            const invSt=(+invoice.total||0)>0&&(+invoice.paid_amount||0)>=(+invoice.total||0)?"paid":(+invoice.paid_amount||0)>0?"partial":"unpaid";
            return (<>
            <div className="card" style={{padding:16,marginBottom:12,borderLeft:`3px solid ${invSt==="paid"?"var(--green)":invSt==="partial"?"var(--yellow)":"var(--red)"}`}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
                <div style={{fontWeight:700,fontSize:15}}>💳 Payment</div>
                <span className="badge" style={{
                  background:invSt==="paid"?"rgba(52,211,153,.15)":invSt==="partial"?"rgba(251,191,36,.15)":"rgba(248,113,113,.15)",
                  color:invSt==="paid"?"var(--green)":invSt==="partial"?"var(--yellow)":"var(--red)",
                  fontSize:12,padding:"4px 10px"
                }}>
                  {invSt==="paid"?"✅ Paid":invSt==="partial"?"💛 Partial":"⏳ Unpaid"}
                </span>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:5}}>
                <div style={{display:"flex",justifyContent:"space-between",fontSize:14}}>
                  <span style={{color:"var(--text3)"}}>Invoice Total</span>
                  <strong style={{fontFamily:"Rajdhani,sans-serif",fontSize:16,color:"var(--accent)"}}>{fmtAmt(invoice.total)}</strong>
                </div>
                {(+invoice.paid_amount||0)>0&&(
                  <div style={{display:"flex",justifyContent:"space-between",fontSize:13}}>
                    <span style={{color:"var(--text3)"}}>Amount Paid</span>
                    <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,color:"var(--green)"}}>{fmtAmt(invoice.paid_amount)}</span>
                  </div>
                )}
                {invSt!=="paid"&&(
                  <div style={{display:"flex",justifyContent:"space-between",fontSize:14,paddingTop:7,borderTop:"1px solid var(--border)",marginTop:2}}>
                    <span style={{fontWeight:600}}>Balance Due</span>
                    <strong style={{fontFamily:"Rajdhani,sans-serif",fontSize:16,color:"var(--red)"}}>{fmtAmt((+invoice.total||0)-(+invoice.paid_amount||0))}</strong>
                  </div>
                )}
              </div>
              {(invoice.payment_method||invoice.payment_date)&&(
                <div style={{marginTop:10,paddingTop:10,borderTop:"1px solid var(--border)",fontSize:12,color:"var(--text3)"}}>
                  {invoice.payment_method&&<span style={{marginRight:8}}>💳 {invoice.payment_method}</span>}
                  {invoice.payment_date&&<span style={{marginRight:8}}>📅 {invoice.payment_date}</span>}
                  {invoice.payment_ref&&<span>Ref: {invoice.payment_ref}</span>}
                </div>
              )}
            </div>
            {invSt!=="paid"
              ? !wsLocked&&<button className="btn btn-success" style={{width:"100%",padding:13,fontSize:15,fontWeight:700}} onClick={()=>setPaymentModal(true)}>💳 Record Payment</button>
              : <div style={{textAlign:"center",padding:"14px",background:"rgba(52,211,153,.1)",border:"1px solid rgba(52,211,153,.3)",borderRadius:10,fontSize:14,fontWeight:700,color:"var(--green)"}}>✅ Fully Paid{invoice.payment_date&&<span style={{fontSize:12,fontWeight:400,color:"var(--text3)",marginLeft:8}}>{invoice.payment_method} · {invoice.payment_date}</span>}</div>
            }
            <div style={{marginTop:8,display:"flex",gap:8,flexWrap:"wrap"}}>
              <button className="btn btn-ghost btn-sm" onClick={()=>setStatementModal(true)}>📋 Statement</button>
              <button className="btn btn-ghost btn-sm" onClick={()=>printWorkshopInvoice(job,items,invoice,settings,vehiclePhotos,vehicles)}>🖨️ Print</button>
              {!wsLocked&&(+invoice.paid_amount||0)>0&&(
                <button className="btn btn-ghost btn-sm" style={{color:"var(--red)"}} onClick={async()=>{
                  if(!window.confirm(`Delete the recorded payment of ${fmtAmt(invoice.paid_amount)}?\n\nThe invoice stays, but goes back to Unpaid so you can record the payment again correctly.`))return;
                  await onUpdateInvoice(invoice.id,{paid_amount:0,status:"unpaid",payment_method:null,payment_date:null,payment_ref:null});
                }}>🗑️ Delete Payment</button>
              )}
              {!wsLocked&&(
                <button className="btn btn-ghost btn-sm" style={{color:"var(--red)",marginLeft:"auto"}} onClick={()=>setDeletingInv(true)}>🗑️ Delete Invoice</button>
              )}
            </div>
          </>);})() : (
            <div style={{textAlign:"center",padding:"36px 16px",color:"var(--text3)"}}>
              <div style={{fontSize:36,marginBottom:10}}>🧾</div>
              <div style={{fontSize:14,marginBottom:14}}>No invoice yet — create one first</div>
              <button className="btn btn-primary" onClick={()=>{setPayPopup(false);setQuotePopup(true);setQuotePopupTab("invoice");}}>Go to Invoice →</button>
            </div>
          )}
          </div>
        </Overlay>
      )}

      {grpModal&&(
        <WorkGroupsModal
          items={items.map(i=>grpOv[i.id]?{...i,...grpOv[i.id]}:i)}
          onApply={applyGroupChanges}
          onClose={()=>setGrpModal(false)}/>
      )}
      {/* Return Quote — supplier picker */}
      {returnQuoteOpen&&!returnQuoteTarget&&(()=>{
        const jobRequests=wsSupplierRequests.filter(r=>r.job_id===job.id).sort((a,b)=>new Date(b.sent_at||b.created_at||0)-new Date(a.sent_at||a.created_at||0));
        return(
          <Overlay onClose={()=>setReturnQuoteOpen(false)}>
            <MHead title="↩️ Return Quote — Select Supplier" onClose={()=>setReturnQuoteOpen(false)}/>
            <div style={{marginBottom:12,fontSize:13,color:"var(--text3)"}}>
              Each row is one inquiry you sent to a supplier (newest first). Tap a row to enter that supplier's prices, or to correct a reply you already saved.
            </div>
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {jobRequests.map(r=>{
                const existing=wsSupplierQuotes.find(q=>q.request_id===r.id);
                // Fall back to digital reply to pre-fill prices when no manual quote exists
                const digReply=!existing?sqReplies.find(rep=>rep.request_id===r.id):null;
                const prefillFromReply=digReply?(()=>{
                  const parts=(() => { try{return JSON.parse(r.parts_list||"[]");}catch{return [];} })();
                  const repItems=(() => { try{return JSON.parse(digReply.items||"[]");}catch{return [];} })();
                  const lineItems=parts.map(pName=>{
                    const ri=repItems.find(ri=>(ri.description||"").toLowerCase()===pName.toLowerCase());
                    return {name:pName,price:ri&&ri.condition!=="no_stock"?String(ri.price||""):"",available:ri?ri.condition==="in_stock"?"In stock":ri.condition==="can_order"?"Can order":"No stock":"",supplier_part_no:ri?.supplier_part_no||"",brand:ri?.brand||""};
                  });
                  return {line_items:JSON.stringify(lineItems)};
                })():null;
                const resolved=existing||prefillFromReply||null;
                return(
                  <button key={r.id}
                    onClick={()=>setReturnQuoteTarget({request:r,existingQuote:resolved})}
                    style={{display:"flex",alignItems:"center",gap:12,padding:"12px 16px",borderRadius:10,border:"1px solid var(--border)",background:"var(--surface2)",cursor:"pointer",textAlign:"left",width:"100%"}}>
                    <span style={{fontSize:22,flexShrink:0}}>📲</span>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:700,fontSize:14}}>{r.supplier_name||r.supplier_phone||"Unknown supplier"}</div>
                      <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>Sent {fmtDT(r.sent_at||r.created_at)}</div>
                      {(()=>{
                        // What this inquiry contains: the parts asked for, and (once replied) how the supplier answered
                        let asked=[]; try{ asked=JSON.parse(r.parts_list||"[]"); }catch{}
                        let lines=[]; try{ lines=JSON.parse(existing?.line_items||"[]"); }catch{}
                        const priced=lines.filter(l=>+l.price>0).length;
                        const noStock=lines.filter(l=>l.available==="No stock").length;
                        return (<>
                          <div style={{fontSize:11,color:"var(--text2)",marginTop:4,lineHeight:1.35,whiteSpace:"normal"}}>
                            📋 Asked for {asked.length} part{asked.length!==1?"s":""}{asked.length>0?": ":""}{asked.slice(0,4).join(", ")}{asked.length>4?` +${asked.length-4} more`:""}
                          </div>
                          {existing&&(
                            <div style={{fontSize:11,color:"var(--green)",marginTop:2}}>
                              💰 {priced} priced{noStock>0?` · 🚫 ${noStock} no stock`:""}{+existing.total>0?` · ${fmtAmt(existing.total)}`:""}{existing.quote_ref?` · Ref ${existing.quote_ref}`:""}
                            </div>
                          )}
                        </>);
                      })()}
                    </div>
                    {existing
                      ? <span style={{fontSize:11,fontWeight:700,color:"var(--green)",background:"rgba(52,211,153,.12)",borderRadius:6,padding:"3px 8px",flexShrink:0}}>✅ Quoted</span>
                      : digReply
                        ? <span style={{fontSize:11,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",borderRadius:6,padding:"3px 8px",flexShrink:0}}>📲 App Reply</span>
                        : <span style={{fontSize:11,fontWeight:700,color:"var(--text3)",background:"var(--surface3)",borderRadius:6,padding:"3px 8px",flexShrink:0}}>Pending</span>
                    }
                  </button>
                );
              })}
            </div>
            <button className="btn btn-ghost" style={{width:"100%",marginTop:14}} onClick={()=>setReturnQuoteOpen(false)}>Cancel</button>
          </Overlay>
        );
      })()}
      {/* Return Quote — price entry (reuses SupplierQuoteModal) */}
      {returnQuoteOpen&&returnQuoteTarget&&(
        <SupplierQuoteModal
          request={returnQuoteTarget.request}
          existingQuote={returnQuoteTarget.existingQuote}
          priceOnly
          jobItems={items}
          recordPartNo={!!wsSuppliers.find(s=>String(s.id)===String(returnQuoteTarget.request.supplier_id))?.record_part_no}
          onDelete={onDeleteWsSupplierRequest&&wsRole!=="mechanic"&&!wsLocked?async()=>{ await onDeleteWsSupplierRequest(returnQuoteTarget.request.id); setReturnQuoteTarget(null); }:null}
          settings={settings}
          onSave={async(d)=>{ if(onSaveWsSupplierQuote) await onSaveWsSupplierQuote(d); setReturnQuoteTarget(null); setReturnQuoteOpen(false); }}
          onClose={()=>setReturnQuoteTarget(null)}/>
      )}

      {/* Add combo modal — adds service labour + all bundled parts in one click */}
      {addingItem==="combo"&&(
        <WorkshopComboModal
          wsServices={wsServices}
          wsStock={wsStock}
          wsId={wsId}
          defaultMarkupPct={wsProfile?.default_markup_pct||0}
          onSaveService={onSaveWsService}
          onDeleteService={onDeleteWsService}
          onAdd={async(comboItemList)=>{ for(const it of comboItemList) await onSaveItem({...it,job_id:job.id}); setAddingItem(null); }}
          onClose={()=>setAddingItem(null)}/>
      )}

      {/* Add item modal */}
      {addingItem&&addingItem!=="combo"&&(
        <WorkshopItemModal
          type={addingItem}
          wsStock={wsStock}
          wsServices={wsServices}
          existingItems={items}
          defaultMarkupPct={wsProfile?.default_markup_pct||0}
          onSave={async(item)=>{ await onSaveItem({...item,job_id:job.id}); }}
          onClose={()=>setAddingItem(null)}
          onGoToStock={onGoToStock}
          onRefresh={onRefresh}
          wsId={wsId}
          parts={parts}
          partFitments={partFitments}
          vehicles={vehicles}
          vehicleMake={job.vehicle_make}
          vehicleModel={job.vehicle_model}
          vehicleLabel={[job.vehicle_make,resolvedVehicleModel].filter(Boolean).join(" ")}
          savedCyl={savedCyl}
          engineCyl={engineCyl}
          savedOil={savedOil}
          engineOil={engineOil}
          vehicleVin={job.vin}
          vehicleYear={job.vehicle_year}
          vehicleEngine={vehicleRecord?.engine||""}
          onRememberOil={rememberOil}
          onRememberCyl={rememberCyl}
          linkedBranchId={wsProfile?.linked_branch_id||null}
          linkedBranchName={branches.find(b=>b.id===wsProfile?.linked_branch_id)?.name||""}
          mainBranchId={mainBranchId}
          t={t}/>
      )}

      {/* Spare shop parts request modal */}
      {wsShopReqModal&&onSaveWsShopRequest&&wsProfile?.linked_branch_id!==mainBranchId&&(
        <WsShopRequestModal
          job={job} items={items} wsProfile={wsProfile}
          existingRequests={localShopRequests}
          parts={parts}
          settings={settings}
          onSend={async(data)=>{ await onSaveWsShopRequest(data); advanceJobStatus("In Progress"); await refreshLocalShopRequests(); setWsShopReqModal(false); }}
          onRefresh={async()=>{ if(onRefresh) await onRefresh(); await refreshLocalShopRequests(); }}
          onClose={()=>setWsShopReqModal(false)}/>
      )}

      {/* Match model from VIN modal */}
      {matchModelOpen&&(()=>{
        const scannedMake=(job.vehicle_make||"").toLowerCase().split(" ")[0];
        const seen=new Set();
        const sq=matchModelSearch.trim().toLowerCase();
        let _jobYear=parseInt(job.vehicle_year);
        if(isNaN(_jobYear)&&job.vin){const _d=decodeVin(job.vin);if(_d?.year&&_d.year!=="?"){const _ys=_d.year.includes("/")?_d.year.split("/").map(s=>s.trim()).sort((a,b)=>b-a)[0]:_d.year;_jobYear=parseInt(_ys);}}
        const _scoreTerm=(matchModelSearch.trim()||(job.vehicle_model||"")).toUpperCase();
        const _scoreCard=(v)=>{
          const vCode=(v.code||"").toUpperCase(),vModel=(v.model||"").toUpperCase(),t=_scoreTerm;
          let s=0;
          if(t){if(vCode&&vCode===t)s+=80;else if(vModel===t)s+=70;else if(vCode&&t.length>=4&&vCode.slice(0,4)===t.slice(0,4))s+=40;else if(vCode&&t.length>=3&&(vCode.includes(t.slice(0,5))||t.includes(vCode.slice(0,5))))s+=25;else if(t.length>=3&&(vModel.includes(t.slice(0,5))||t.includes(vModel.slice(0,5))))s+=20;}
          if(!isNaN(_jobYear)){const from=parseInt(v.year_from||0),to=v.year_to?parseInt(v.year_to):new Date().getFullYear()+1;if(_jobYear>=from&&_jobYear<=to){const range=Math.max(1,to-from);s+=Math.max(2,Math.min(20,Math.round(20-range*0.4)));}}
          return Math.min(100,s);
        };
        const modelCards=vehicles.filter(v=>{
          if(!v.model) return false;
          if(scannedMake&&!(v.make||"").toLowerCase().includes(scannedMake)) return false;
          const dedupKey=v.code?`code:${v.code}`:`model:${v.model}`;
          if(seen.has(dedupKey)) return false;
          seen.add(dedupKey);
          // Match ANY word of the search, not the whole string as one substring —
          // the box is pre-filled with the job's full stored model text (e.g.
          // "W203 C240"), and requiring "C240" to literally appear in the vehicle
          // record (it never will — that's an engine variant, not a catalog code)
          // silently zeroed out every result, even the obviously-correct W203 ones.
          if(sq){
            const hay=`${v.model} ${v.make} ${v.code||""} ${v.variant||""}`.toLowerCase();
            const tokens=sq.split(/\s+/).filter(Boolean);
            if(tokens.length&&!tokens.some(tok=>hay.includes(tok))) return false;
          }
          return true;
        }).map(v=>({...v,_score:_scoreCard(v)})).sort((a,b)=>b._score-a._score);
        const pickModel=async(model)=>{
          setMatchModelOpen(false);
          // Update job
          await onSaveJob({...job,vehicle_model:model});
          // Update vehicle record if one is linked
          if(vehicleRecord) await onSaveWsVehicle({...vehicleRecord,model});
          // Save to global VIN cache
          if(job.vin&&job.vin.length>=12){
            const vin_prefix=job.vin.slice(0,12).toUpperCase();
            await api.upsert("ws_vin_model_cache",{vin_prefix,make:job.vehicle_make||"",model}).catch(()=>{});
          }
        };
        return(
          <Overlay onClose={()=>setMatchModelOpen(false)} wide>
            <MHead title="🔗 Match Vehicle Model" onClose={()=>{ setMatchModelOpen(false); setMatchModelSearch(""); setMatchCompareIdx(null); setMatchAutoSuggestion(null); }}
              actions={onRefreshVehicles&&(
                <button className="btn btn-ghost btn-sm" disabled={vehRefreshing}
                  onClick={async()=>{ setVehRefreshing(true); try{await onRefreshVehicles();}finally{setVehRefreshing(false);} }}
                  style={{padding:"6px 10px",minWidth:32}} title="Fetch new vehicle data">
                  <span style={{display:"inline-block",animation:vehRefreshing?"spin 0.8s linear infinite":"none",fontSize:15,lineHeight:1}}>🔄</span>
                </button>
              )}/>
            {/* Job car photos + selected candidate photos — pinned together, tap either to compare side-by-side */}
            {(()=>{
              const PHOTO_LABELS=["Front","Rear","Side"];
              const allPhotos=[
                {src:toImgUrl(vehiclePhotos.front||""),label:"Front"},
                {src:toImgUrl(vehiclePhotos.rear||""), label:"Rear"},
                {src:toImgUrl(vehiclePhotos.side||""), label:"Side"},
              ];
              const photos=allPhotos.filter(p=>p.src);
              const sv=matchModelSelected;
              const allSvPhotos=[
                {src:toImgUrl(sv?.photo_front||""),label:"Front"},
                {src:toImgUrl(sv?.photo_rear||""), label:"Rear"},
                {src:toImgUrl(sv?.photo_side||""), label:"Side"},
              ];
              const svPhotos=allSvPhotos.filter(p=>p.src);
              if(!photos.length&&!sv) return null;
              const jobTitle=`🚗 This car — ${[job.vehicle_reg,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" · ")}`;
              const svTitle=sv?`🔗 Our vehicle — ${sv.model}${sv.code?` · ${sv.code}`:""}`:"";
              const openCompare=(label)=>setMatchCompareIdx(PHOTO_LABELS.indexOf(label));
              const photoRow=(list,border,onClick)=>(
                <div style={{display:"grid",gridTemplateColumns:`repeat(${list.length},1fr)`,gap:6}}>
                  {list.map(p=>(
                    <div key={p.label} style={{position:"relative",borderRadius:8,overflow:"hidden",cursor:"zoom-in",border:`2px solid ${border}`}}
                      onClick={()=>onClick(p.label)}>
                      <img src={p.src} alt={p.label} style={{width:"100%",height:90,objectFit:"contain",display:"block",background:"#f0f0f0"}}
                        onError={e=>e.target.parentNode.style.display="none"}/>
                      <div style={{position:"absolute",bottom:0,left:0,right:0,padding:"2px 7px",background:"rgba(0,0,0,.55)",fontSize:10,fontWeight:700,color:"#fff",textAlign:"center"}}>
                        {p.label}
                      </div>
                      <div style={{position:"absolute",top:4,right:6,fontSize:14,color:"rgba(255,255,255,.8)"}}>🔍</div>
                    </div>
                  ))}
                </div>
              );
              return(
                <>
                  {matchCompareIdx!==null&&(
                    <CompareLightbox
                      left={{title:jobTitle,photos:allPhotos}}
                      right={{title:svTitle||"Select a candidate to compare",photos:allSvPhotos}}
                      labels={PHOTO_LABELS}
                      startIdx={matchCompareIdx}
                      onClose={()=>setMatchCompareIdx(null)}/>
                  )}
                  <div style={{position:"sticky",top:0,zIndex:5,background:"var(--surface)",paddingBottom:8,marginBottom:4,borderBottom:"1px solid var(--border)"}}>
                    {photos.length>0&&(
                      <div style={{marginBottom:sv?8:0}}>
                        <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",marginBottom:6}}>
                          {jobTitle}
                        </div>
                        {photoRow(photos,"var(--accent)",openCompare)}
                      </div>
                    )}
                    {sv&&(
                      <div>
                        <div style={{fontSize:11,fontWeight:700,color:"var(--blue)",textTransform:"uppercase",letterSpacing:".06em",marginBottom:6}}>
                          {svTitle}
                        </div>
                        {svPhotos.length>0
                          ? photoRow(svPhotos,"var(--blue)",openCompare)
                          : <div style={{fontSize:12,color:"var(--text3)",textAlign:"center",padding:"14px 0",background:"var(--surface2)",borderRadius:8}}>No photos in database for this model</div>
                        }
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
            <div style={{marginBottom:10,padding:"10px 14px",background:"var(--surface2)",borderRadius:10,fontSize:13,display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
              <span>🚗 {job.vehicle_reg}</span>
              {job.vehicle_make&&<span>Make: <strong>{job.vehicle_make}</strong></span>}
              {job.vehicle_model&&<span>Current model: <strong>{job.vehicle_model}</strong></span>}
              {job.vehicle_year&&<span>Year: <strong>{job.vehicle_year}</strong></span>}
              {job.vin&&<span style={{fontFamily:"DM Mono,monospace",fontSize:11}}>VIN: {job.vin}</span>}
              {!wsLocked&&<button className="btn btn-ghost btn-sm" style={{marginLeft:"auto",fontSize:11,padding:"4px 10px"}} onClick={()=>setEditJob(true)}>✏️ Edit</button>}
            </div>
            {/* VIN decoded info — collapsed by default to leave room for photo comparison */}
            {job.vin&&(()=>{
              const d=decodeVin(job.vin);
              if(!d) return null;
              const fields=[
                d.year&&{k:"Year",v:d.year},
                d.country&&{k:"Origin",v:d.country},
                d.make&&{k:"Make",v:d.make},
                d.model&&{k:"Model",v:d.model},
                d.plant&&{k:"Plant",v:d.plant},
              ].filter(Boolean);
              if(!fields.length) return null;
              return(
                <div style={{marginBottom:10,background:"rgba(96,165,250,.08)",border:"1px solid rgba(96,165,250,.25)",borderRadius:8,overflow:"hidden"}}>
                  <button type="button" onClick={()=>setMatchVinInfoOpen(o=>!o)} style={{width:"100%",display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 12px",background:"none",border:"none",cursor:"pointer"}}>
                    <span style={{fontSize:10,color:"var(--blue)",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em"}}>📡 VIN Decoded</span>
                    <span style={{fontSize:11,color:"var(--blue)",fontWeight:700}}>{matchVinInfoOpen?"▲ Hide":"▼ Show"}</span>
                  </button>
                  {matchVinInfoOpen&&(
                    <div style={{padding:"0 12px 10px"}}>
                      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
                        {fields.map(f=>(
                          <div key={f.k} style={{fontSize:11,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:6,padding:"3px 9px",lineHeight:1.5}}>
                            <span style={{color:"var(--text3)",marginRight:4}}>{f.k}:</span>
                            <span style={{fontWeight:700}}>{f.v}</span>
                          </div>
                        ))}
                      </div>
                      {/* VIN tool links — small */}
                      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                        {[...vinSearchLinks,
                          {label:"AutoZone",  icon:"🔴", color:"#dc2626", bg:"rgba(220,38,38,.12)",  href:`https://www.autozoneonline.co.za/t/index?q=${encodeURIComponent(job.vin)}`},
                          {label:"Amayama",   icon:"🔧", color:"#0ea5e9", bg:"rgba(14,165,233,.12)", href:`https://www.amayama.com/search/?q=${encodeURIComponent(job.vin)}`},
                          {label:"WolfOil",   icon:"🛢️", color:"#ff7a2e", bg:"rgba(255,122,46,.12)", href:"https://za.wolfoil.com/en-us/oil-finder"},
                        ].map(lk=>(
                          <a key={lk.label} href={lk.href} target="_blank" rel="noopener noreferrer"
                            onClick={lk.copyVin?()=>navigator.clipboard.writeText(job.vin):undefined}
                            style={{display:"inline-flex",alignItems:"center",gap:5,padding:"4px 10px",
                              background:lk.bg,border:`1px solid ${lk.color}44`,borderRadius:8,
                              color:lk.color,textDecoration:"none",fontSize:11,fontWeight:600,whiteSpace:"nowrap"}}>
                            <span>{lk.icon}</span><span>{lk.label.replace(/ 🔋/,"")}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
            {/* VIN cache banner — only when from previously confirmed match */}
            {matchAutoSuggestion?.source==="cache"&&(()=>{
              const sv=matchAutoSuggestion.vehicle;
              const img=toImgUrl(sv.photo_front||"");
              return(
                <div style={{marginBottom:14,padding:"10px 14px",background:"rgba(52,211,153,.08)",border:"1px solid rgba(52,211,153,.35)",borderRadius:10,display:"flex",gap:10,alignItems:"center"}}>
                  {img
                    ?<img src={img} alt={sv.model} style={{width:56,height:40,objectFit:"cover",borderRadius:7,flexShrink:0}} onError={e=>e.target.style.display="none"}/>
                    :<div style={{width:56,height:40,background:"var(--surface3)",borderRadius:7,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>🚗</div>
                  }
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:10,fontWeight:700,color:"var(--green)",textTransform:"uppercase",letterSpacing:".06em",marginBottom:2}}>🧠 VIN cache — previously confirmed</div>
                    <div style={{fontWeight:700,fontSize:13}}>{sv.model}</div>
                    {sv.code&&<div style={{fontSize:11,color:"var(--accent)"}}>{sv.code}</div>}
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={()=>setMatchAutoSuggestion(null)} style={{flexShrink:0}}>✕</button>
                </div>
              );
            })()}
            <div style={{marginBottom:12,display:"flex",gap:8,alignItems:"center"}}>
              <input className="inp" autoFocus value={matchModelSearch} onChange={e=>setMatchModelSearch(e.target.value)}
                placeholder="Search model, code…" style={{flex:1}}/>
              {matchModelSearch&&<button className="btn btn-ghost btn-sm" onClick={()=>setMatchModelSearch("")}>✕</button>}
            </div>
            {modelCards.length===0
              ? <div style={{textAlign:"center",padding:24,color:"var(--text3)",fontSize:13}}>
                  No {job.vehicle_make||""} vehicles with model codes found in your records yet.
                </div>
              : <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))",gap:12,marginBottom:16}}>
                  {modelCards.map(v=>{
                    const img=toImgUrl(v.photo_front||"");
                    const isCurrent=v.model===job.vehicle_model||v.code===job.vehicle_model;
                    const isSel=matchModelSelected?.id===v.id;
                    const pct=v._score||0;
                    const isTopMatch=isSel&&pct>=30;
                    const borderColor=isSel?(isTopMatch?"var(--green)":"var(--accent)"):isCurrent?"rgba(52,211,153,.4)":"var(--border)";
                    const bgColor=isSel?(isTopMatch?"rgba(52,211,153,.1)":"rgba(255,122,46,.12)"):isCurrent?"rgba(52,211,153,.06)":"var(--surface2)";
                    return(
                      <button key={v.id} onClick={()=>setMatchModelSelected(isSel?null:v)} style={{
                        background:bgColor,
                        border:`2px solid ${borderColor}`,
                        borderRadius:12,padding:0,cursor:"pointer",overflow:"hidden",textAlign:"left",
                        transition:"border-color .15s,box-shadow .15s",position:"relative",
                      }}
                      onMouseEnter={e=>{if(!isSel){e.currentTarget.style.borderColor="var(--accent)";e.currentTarget.style.boxShadow="var(--glow)";}}}
                      onMouseLeave={e=>{if(!isSel){e.currentTarget.style.borderColor=isCurrent?"rgba(52,211,153,.4)":"var(--border)";e.currentTarget.style.boxShadow="none";}}}>
                        {/* Score badge */}
                        {pct>0&&<div style={{position:"absolute",top:5,right:5,zIndex:2,background:pct>=70?"rgba(52,211,153,.85)":pct>=40?"rgba(251,191,36,.85)":"rgba(100,116,139,.7)",color:"#fff",fontSize:10,fontWeight:700,padding:"2px 6px",borderRadius:8,lineHeight:1.4}}>
                          {isSel&&isTopMatch?"✓ ":""}{pct}%
                        </div>}
                        {img
                          ? <img src={img} alt={v.model} style={{width:"100%",height:110,objectFit:"contain",display:"block",background:"#f0f0f0"}} onError={e=>e.target.style.display="none"}/>
                          : <div style={{width:"100%",height:100,background:"var(--surface3)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:32}}>🚗</div>
                        }
                        <div style={{padding:"8px 10px"}}>
                          <div style={{fontWeight:700,fontSize:13}}>{v.model}{isCurrent?" ✓":""}</div>
                          {v.code&&<div style={{fontSize:11,color:"var(--accent)",fontWeight:600}}>{v.code}</div>}
                          <div style={{fontSize:11,color:"var(--text3)"}}>{v.make}</div>
                          {(v.year_from||v.year_to)&&<div style={{fontSize:11,color:"var(--blue)",marginTop:2}}>{v.year_from||"?"}{v.year_to&&v.year_to!==v.year_from?` – ${v.year_to}`:""}</div>}
                        </div>
                      </button>
                    );
                  })}
                </div>
            }
            {/* Confirm bar when a card is selected — photos now shown pinned at top for comparison */}
            {matchModelSelected&&(()=>{
              const sv=matchModelSelected;
              return(
                <div style={{marginBottom:16,padding:14,background:"var(--surface)",border:"2px solid var(--accent)",borderRadius:14}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
                    <div>
                      <div style={{fontWeight:700,fontSize:15}}>{sv.model}</div>
                      {sv.code&&<div style={{fontSize:12,color:"var(--accent)",fontWeight:700}}>{sv.code}</div>}
                      <div style={{fontSize:12,color:"var(--text3)"}}>{sv.make}{(sv.year_from||sv.year_to)?` · ${sv.year_from||"?"}${sv.year_to&&sv.year_to!==sv.year_from?` – ${sv.year_to}`:""}`:""}</div>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={()=>setMatchModelSelected(null)}>✕</button>
                  </div>
                  <div style={{display:"flex",gap:8}}>
                    <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setMatchModelSelected(null)}>← Back</button>
                    <button className="btn btn-primary" style={{flex:2}} onClick={()=>{ pickModel(sv.code||sv.model); setMatchModelSelected(null); }}>
                      ✅ Confirm — {sv.model}
                    </button>
                  </div>
                </div>
              );
            })()}
            {/* Can't match the car — send request to admin */}
            {matchReqDone&&<div style={{marginBottom:12,padding:"8px 12px",background:"rgba(34,197,94,.08)",border:"1px solid rgba(34,197,94,.25)",borderRadius:8,fontSize:12,color:"var(--green)",fontWeight:600}}>✅ Vehicle request sent — admin will add it shortly.</div>}
            {!matchReqDone&&!matchReqOpen&&(
              <button className="btn btn-ghost btn-sm" style={{width:"100%",marginBottom:12,color:"var(--text3)"}}
                onClick={()=>{
                  setMatchReqForm({make:(job.vehicle_make||"").toUpperCase(),model:(matchModelSearch||job.vehicle_model||"").toUpperCase(),year_from:job.vehicle_year||"",year_to:"",vin:job.vin||"",engine_no:job.engine_no||"",reg:job.vehicle_reg||"",notes:"",photo1:toImgUrl(vehiclePhotos.front||""),photo2:toImgUrl(vehiclePhotos.rear||"")});
                  setMatchReqOpen(true);
                }}>
                🚗 Can't find the right car? Send request to admin
              </button>
            )}
            {matchReqOpen&&(
              <div style={{marginBottom:12,background:"rgba(99,102,241,.06)",border:"1px solid rgba(99,102,241,.25)",borderRadius:10,padding:"12px 14px"}}>
                <div style={{fontWeight:700,fontSize:13,marginBottom:10,color:"var(--accent)"}}>🚗 Request New Vehicle</div>
                <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
                  <input className="inp" placeholder="Make *" value={matchReqForm.make} onChange={e=>setMatchReqForm(p=>({...p,make:e.target.value.toUpperCase()}))} style={{flex:"1 1 100px",textTransform:"uppercase"}}/>
                  <input className="inp" placeholder="Model *" value={matchReqForm.model} onChange={e=>setMatchReqForm(p=>({...p,model:e.target.value.toUpperCase()}))} style={{flex:"1 1 100px",textTransform:"uppercase"}}/>
                </div>
                <div style={{display:"flex",gap:8,marginBottom:8}}>
                  <input className="inp" placeholder="Year from *" type="number" value={matchReqForm.year_from} onChange={e=>setMatchReqForm(p=>({...p,year_from:e.target.value}))} style={{flex:1}}/>
                  <input className="inp" placeholder="Year to" type="number" value={matchReqForm.year_to} onChange={e=>setMatchReqForm(p=>({...p,year_to:e.target.value}))} style={{flex:1}}/>
                </div>
                <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
                  <input className="inp" placeholder="VIN" value={matchReqForm.vin} onChange={e=>setMatchReqForm(p=>({...p,vin:e.target.value.toUpperCase()}))} style={{flex:"2 1 120px",fontFamily:"monospace",textTransform:"uppercase"}}/>
                  <input className="inp" placeholder="Engine No" value={matchReqForm.engine_no} onChange={e=>setMatchReqForm(p=>({...p,engine_no:e.target.value.toUpperCase()}))} style={{flex:"1 1 80px",fontFamily:"monospace",textTransform:"uppercase"}}/>
                  <input className="inp" placeholder="Reg" value={matchReqForm.reg} onChange={e=>setMatchReqForm(p=>({...p,reg:e.target.value.toUpperCase()}))} style={{flex:"1 1 70px",textTransform:"uppercase"}}/>
                </div>
                <input className="inp" placeholder="Notes (optional)" value={matchReqForm.notes} onChange={e=>setMatchReqForm(p=>({...p,notes:e.target.value}))} style={{marginBottom:10}}/>
                {(matchReqForm.photo1||matchReqForm.photo2)&&(
                  <div style={{display:"flex",gap:8,marginBottom:10}}>
                    {[["Front",matchReqForm.photo1],["Rear",matchReqForm.photo2]].filter(([,u])=>u).map(([label,url])=>(
                      <div key={label} style={{flex:1,borderRadius:8,overflow:"hidden",border:"1px solid var(--border)"}}>
                        <img src={url} alt={label} style={{width:"100%",height:80,objectFit:"cover",display:"block"}} onError={e=>e.target.style.display="none"}/>
                        <div style={{fontSize:10,textAlign:"center",padding:"3px 0",color:"var(--text3)",background:"var(--surface2)"}}>📎 {label} attached</div>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{display:"flex",gap:8}}>
                  <button className="btn btn-primary btn-sm" disabled={matchReqSaving||!matchReqForm.make.trim()||!matchReqForm.model.trim()||!matchReqForm.year_from} onClick={async()=>{
                    setMatchReqSaving(true);
                    try{
                      await api.insert("vehicle_requests",{
                        make:matchReqForm.make.trim(),model:matchReqForm.model.trim(),
                        year_from:matchReqForm.year_from?+matchReqForm.year_from:null,
                        year_to:matchReqForm.year_to?+matchReqForm.year_to:null,
                        vin:matchReqForm.vin||null,engine_no:matchReqForm.engine_no||null,reg:matchReqForm.reg||null,
                        notes:matchReqForm.notes||null,
                        photo1:matchReqForm.photo1||null,photo2:matchReqForm.photo2||null,
                        status:"pending",requested_by:userCtx?.id||null,branch_id:null,
                      });
                      setMatchReqDone(true);setMatchReqOpen(false);
                    }catch{}finally{setMatchReqSaving(false);}
                  }}>{matchReqSaving?"Sending…":"Send Request"}</button>
                  <button className="btn btn-ghost btn-sm" onClick={()=>setMatchReqOpen(false)}>Cancel</button>
                </div>
              </div>
            )}
            <button className="btn btn-ghost" style={{width:"100%"}} onClick={()=>{ setMatchModelOpen(false); setMatchModelSearch(""); setMatchModelSelected(null); setMatchAutoSuggestion(null); setMatchReqOpen(false); setMatchReqDone(false); }}>Cancel</button>
          </Overlay>
        );
      })()}

      {/* Edit job modal */}
      {editJob&&(
        <WorkshopJobModal job={job} wsCustomers={wsCustomers} wsVehicles={wsVehicles} jobs={[]} wsId={wsId}
          onSave={async(d,onProgress)=>{ await onSaveJob(d,onProgress); setEditJob(false); }}
          onReopenJob={async(d)=>{ await onSaveJob(d); setEditJob(false); }}
          onClose={()=>setEditJob(false)} t={t}/>
      )}

      {/* Record a deposit the customer already paid against the quotation */}
      {depositModal&&quote&&(
        <WsDepositModal quote={quote} settings={settings}
          onSave={async(d)=>{ await onSaveQuote({...quote,...d}); setDepositModal(false); }}
          onClose={()=>setDepositModal(false)}/>
      )}

      {/* Create invoice modal (also used for quote→invoice conversion) */}
      {creatingInv&&(
        <WorkshopInvoiceModal
          job={job}
          items={quoteSrcForInv?.selected_item_ids
            ? (()=>{ try{ const ids=new Set(JSON.parse(quoteSrcForInv.selected_item_ids)); const f=items.filter(i=>ids.has(i.id)); return f.length>0?f:items; }catch{ return items; } })()
            : items}
          settings={settings}
          prefill={quoteSrcForInv ? {
            invCust:  quoteSrcForInv.quote_customer||"",
            invPhone: quoteSrcForInv.quote_phone||"",
            invEmail: quoteSrcForInv.quote_email||"",
            dueDate:  quoteSrcForInv.valid_until||"",
            discountType:quoteSrcForInv.discount_type, discountValue:quoteSrcForInv.discount_value, discountAmount:quoteSrcForInv.discount_amount,
            notes:    `Converted from Quote ${quoteSrcForInv.id}${quoteSrcForInv.notes?"\n"+quoteSrcForInv.notes:""}`,
            deposit:  (+quoteSrcForInv.deposit_paid||0)>0?{amount:+quoteSrcForInv.deposit_paid,method:quoteSrcForInv.deposit_method,date:quoteSrcForInv.deposit_date,ref:quoteSrcForInv.deposit_ref}:null,
          } : {}}
          onSave={async(inv, payNow=false)=>{
            await onSaveInvoice(inv);
            if(quoteSrcForInv) await onSaveQuote({...quoteSrcForInv, status:"converted"});
            setCreatingInv(false);
            setQuoteSrcForInv(null);
            if(payNow) setPendingPayModal(true);
          }}
          onClose={()=>{ setCreatingInv(false); setQuoteSrcForInv(null); }} t={t}/>
      )}

      {/* Edit invoice modal */}
      {editingInv&&invoice&&(
        <WsInvoiceEditModal
          invoice={invoice}
          onSave={async(data)=>{ await onUpdateInvoice(invoice.id,data); setEditingInv(false); }}
          onClose={()=>setEditingInv(false)}/>
      )}

      {/* Record payment modal */}
      {paymentModal&&invoice&&(
        <WsPaymentModal
          invoice={invoice}
          settings={settings}
          onSave={async(data)=>{ await onUpdateInvoice(invoice.id,data); setPaymentModal(false); }}
          onClose={()=>setPaymentModal(false)}/>
      )}

      {/* Statement modal */}
      {statementModal&&invoice&&(
        <WsStatementModal
          invoice={invoice} job={job} items={items} settings={settings}
          onClose={()=>setStatementModal(false)}
          onPrint={()=>printWorkshopInvoice(job,items,invoice,settings,vehiclePhotos,vehicles)}/>
      )}

      {/* Create/Edit quote modal */}
      {quoteModal&&(
        <WsQuoteModal
          job={job} items={quoteItems} subtotal={quoteSubtotal} tax={quoteTax} total={quoteTotal}
          existing={creatingNewQuote?null:quote} settings={settings} vehicles={vehicles} parts={parts}
          wsSupplierQuotes={wsSupplierQuotes} wsSupplierRequests={wsSupplierRequests} sqReplies={sqReplies}
          onApplySupplierPrice={onApplySupplierPrice}
          onSave={async(q)=>{ const savedId=await onSaveQuote(q); setActiveQuoteId(savedId||null); setQuoteModal(false); setCreatingNewQuote(false); }}
          onClose={()=>{ setQuoteModal(false); setCreatingNewQuote(false); }}/>
      )}

      {/* Delete quote confirm */}
      {deletingQuote&&quote&&(
        <Overlay onClose={()=>setDeletingQuote(false)}>
          <MHead title="🗑️ Delete Quotation" onClose={()=>setDeletingQuote(false)}/>
          <p style={{color:"var(--text2)",marginBottom:18}}>
            Delete quotation <code style={{fontFamily:"DM Mono,monospace"}}>{quote.id}</code>?
          </p>
          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setDeletingQuote(false)}>Cancel</button>
            <button className="btn btn-danger" style={{flex:1}} onClick={async()=>{ await onDeleteQuote(quote.id); setActiveQuoteId(null); setDeletingQuote(false); }}>Delete</button>
          </div>
        </Overlay>
      )}

      {/* Delete invoice confirm */}
      {deletingInv&&invoice&&(
        <Overlay onClose={()=>setDeletingInv(false)}>
          <MHead title="🗑️ Delete Invoice" onClose={()=>setDeletingInv(false)}/>
          <p style={{color:"var(--text2)",marginBottom:18}}>
            Delete invoice <code style={{fontFamily:"DM Mono,monospace"}}>{invoice.id}</code>?
            The job will revert to <strong>In Progress</strong>.
          </p>
          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setDeletingInv(false)}>Cancel</button>
            <button className="btn btn-danger" style={{flex:1}} onClick={async()=>{
              await onDeleteInvoice(invoice.id,job.id);
              setDeletingInv(false);
            }}>Delete</button>
          </div>
        </Overlay>
      )}

      {/* Send for Approval modal */}
      {approvalModal&&quote&&(
        <QuoteApprovalModal
          quote={quote} job={job} items={quote.selected_item_ids
            ? (()=>{ try{ const ids=new Set(JSON.parse(quote.selected_item_ids)); const f=items.filter(i=>ids.has(i.id)); return f.length>0?f:items; }catch{ return items; } })()
            : items} settings={settings}
          vehiclePhotos={vehiclePhotos}
          wsProfile={wsProfile} onSaveWsProfile={onSaveWsProfile}
          onSend={async(depositMsg)=>{
            const token = await onSendQuoteForApproval(quote.id, depositMsg, approvalView);
            return `${window.location.origin}${window.location.pathname}?wsq=${token}`;
          }}
          onClose={()=>setApprovalModal(false)}/>
      )}

      {/* Collection/Delivery label modal */}
      {deliveryModal&&(
        <DeliveryLabelModal
          job={job} settings={settings}
          onClose={()=>setDeliveryModal(false)}/>
      )}

      {showReplies&&(
        <Overlay onClose={()=>setShowReplies(false)}>
          <MHead title="💬 Replies & prices" sub={`${job.vehicle_reg||job.id} · from the job card link`} onClose={()=>setShowReplies(false)}/>
          {replies.length===0&&<div style={{padding:20,textAlign:"center",color:"var(--text3)"}}>No replies yet.</div>}
          {replies.map(r=>{
            const ls=replyLines(r);
            return (
              <div key={r.id} style={{border:"1px solid var(--border)",borderRadius:10,padding:12,marginBottom:10,background:"var(--surface2)"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:8,marginBottom:8}}>
                  <div style={{fontWeight:700,fontSize:15}}>{r.mechanic_name} <span style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",marginLeft:4}}>{r.role||""}</span></div>
                  <div style={{fontSize:11,color:"var(--text3)"}}>{r.created_at?fmtDT(r.created_at):""}</div>
                </div>
                {ls.map((l,i)=>(
                  <div key={i} style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:13,padding:"3px 0",borderTop:i?"1px dashed var(--border)":"none"}}>
                    <span>{l.description}</span><span style={{fontFamily:"DM Mono,monospace",flexShrink:0}}>{fmtAmt(l.price)}</span>
                  </div>
                ))}
                <div style={{display:"flex",justifyContent:"space-between",marginTop:8,paddingTop:8,borderTop:"1px solid var(--border)",fontWeight:700}}>
                  <span>Total</span><span style={{color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:18}}>{fmtAmt(r.total??ls.reduce((s,l)=>s+(+l.price||0),0))}</span>
                </div>
                {r.note&&<div style={{fontSize:12,color:"var(--text2)",marginTop:6,whiteSpace:"pre-line"}}>📝 {r.note}</div>}
                {wsRole!=="mechanic"&&(
                  <div style={{marginTop:10,paddingTop:10,borderTop:"1px solid var(--border)"}}>
                    <div style={{fontSize:12,fontWeight:700,marginBottom:8,color:r.decision==="accepted"?"var(--green)":r.decision==="rejected"?"var(--red)":"var(--text3)"}}>
                      {r.decision==="accepted"?`✅ Accepted${r.decided_at?` · ${fmtDT(r.decided_at)}`:""}`:r.decision==="rejected"?`❌ Rejected, waiting for his new price${r.decision_note?` · “${r.decision_note}”`:""}`:"⏳ Not decided yet"}
                    </div>
                    {decUi&&decUi.id===r.id&&decUi.mode==="reject"?(
                      <div style={{display:"flex",flexDirection:"column",gap:8}}>
                        <input className="inp" autoFocus value={decUi.note} onChange={e=>setDecUi(u=>({...u,note:e.target.value}))} placeholder="What should he change? e.g. Please bring it down to R2,000"/>
                        <div style={{display:"flex",gap:8}}>
                          <button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>setDecUi(null)}>Cancel</button>
                          <button className="btn btn-primary btn-sm" style={{flex:2,background:"var(--red)",borderColor:"var(--red)"}} onClick={async()=>{ if(await decideReply(r,"rejected",decUi.note)) setDecUi({id:r.id,mode:"done",kind:"rejected",note:decUi.note}); }}>❌ Reject and let him change</button>
                        </div>
                      </div>
                    ):(
                      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                        {r.decision!=="accepted"&&<button className="btn btn-primary btn-sm" style={{background:"var(--green)",borderColor:"var(--green)"}} disabled={wsLocked} onClick={async()=>{ if(await decideReply(r,"accepted")) setDecUi({id:r.id,mode:"done",kind:"accepted"}); }}>✅ Accept</button>}
                        {r.decision!=="accepted"&&r.decision!=="rejected"&&<button className="btn btn-ghost btn-sm" style={{color:"var(--red)"}} disabled={wsLocked} onClick={()=>setDecUi({id:r.id,mode:"reject",note:""})}>❌ Reject…</button>}
                        {r.decision==="accepted"&&<button className="btn btn-ghost btn-sm" disabled={wsLocked} onClick={async()=>{ if(window.confirm("Let him change his price again?")&&await decideReply(r,null)) setDecUi({id:r.id,mode:"done",kind:"reopened"}); }}>↩ Let him change it</button>}
                        {(r.decision==="accepted"||r.decision==="rejected"||(decUi&&decUi.id===r.id&&decUi.mode==="done"))&&<button className="btn btn-ghost btn-sm" style={{color:"#25D366"}}
                          onClick={()=>{const fresh=decUi&&decUi.id===r.id&&decUi.mode==="done";tellMechDecision(r,fresh?decUi.kind:r.decision,fresh?decUi.note:r.decision_note);}}>
                          💬 {r.decision==="rejected"?"Resend to":"Tell"} {r.mechanic_name} on WhatsApp</button>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </Overlay>
      )}

      {sendMech&&(
        <Overlay onClose={()=>setSendMech(null)}>
          <MHead title="📤 Send Job Card" sub={`${job.vehicle_reg||job.id} · to a mechanic or painter`} onClose={()=>setSendMech(null)}/>
          {sendMech.busy&&<div style={{padding:20,textAlign:"center",color:"var(--text3)"}}>Preparing link…</div>}
          {sendMech.err&&<div style={{color:"var(--red)",fontSize:13,marginBottom:12}}>⚠ {sendMech.err}</div>}
          {!sendMech.busy&&!sendMech.err&&(<>
            {sends.length>0&&(
              <div style={{border:"1px solid var(--border)",borderRadius:10,marginBottom:14,overflow:"hidden"}}>
                <div style={{fontSize:11,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".06em",padding:"8px 12px",background:"var(--surface2)"}}>Sent so far ({sends.length})</div>
                <div style={{maxHeight:300,overflowY:"auto",padding:8,display:"flex",flexDirection:"column",gap:8}}>
                  {sends.map(sd=>{
                    const rp=replyAfter(sd.name,sd.sent_at);
                    const isP=sd.role==="painter";
                    return (
                      <div key={sd.id} style={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:12,padding:"10px 12px",fontSize:12,boxShadow:"0 1px 3px rgba(0,0,0,.06)"}}>
                        <div style={{display:"flex",alignItems:"center",gap:8}}>
                          <span style={{fontSize:20,flexShrink:0}}>{isP?"🎨":"🔧"}</span>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontWeight:700,fontSize:14,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{sd.name}</div>
                            <div style={{fontSize:10,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".05em"}}>{isP?"Painter":"Mechanic"}</div>
                          </div>
                          {rp
                            ? <button onClick={()=>{setSendMech(null);setShowReplies(true);}} style={{fontSize:11,fontWeight:700,color:"var(--green)",background:"rgba(52,211,153,.12)",borderRadius:99,padding:"3px 10px",border:"none",cursor:"pointer",flexShrink:0,whiteSpace:"nowrap"}}>✅ Replied · {fmtAmt(rp.total??0)}</button>
                            : <span style={{fontSize:11,fontWeight:600,color:"var(--text3)",background:"var(--surface3)",borderRadius:99,padding:"3px 10px",flexShrink:0,whiteSpace:"nowrap"}}>⏳ Waiting</span>}
                        </div>
                        <div style={{fontSize:11,color:"var(--text3)",margin:"6px 0 8px",display:"flex",flexWrap:"wrap",gap:"2px 10px"}}>
                          {sd.phone&&<span>📞 {sd.phone}</span>}
                          <span>🕒 {fmtDT(sd.sent_at)}</span>
                        </div>
                        <div style={{display:"flex",gap:6}}>
                          <button type="button" onClick={()=>setPayFor({name:sd.name,role:sd.role,phone:sd.phone||""})} title="Payment and balance for this person"
                            style={{flex:1,fontSize:11,fontWeight:700,color:"var(--accent)",background:"rgba(255,122,46,.1)",border:"1px solid rgba(255,122,46,.35)",borderRadius:8,padding:"6px 8px",cursor:"pointer",whiteSpace:"nowrap"}}>💼 Payment &amp; balance</button>
                          <button type="button" title="Send to this person again" className="btn btn-ghost btn-xs" style={{flexShrink:0,borderRadius:8,padding:"6px 12px"}}
                            onClick={()=>{const role=sd.role==="painter"?"painter":"mechanic";const c=sendMech.contacts.find(x=>(x.name||"").trim().toLowerCase()===(sd.name||"").trim().toLowerCase());
                              setSendMech(s=>({...s,role,name:sd.name,phone:sd.phone||"",contactId:c?c.id:"",save:false,msg:buildJobMsg(role,withTo(s.link,sd.name,role),sd.name)}));}}>↻ Resend</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div style={{display:"flex",gap:8,marginBottom:14}}>
              {[["mechanic","🔧 Mechanic"],["painter","🎨 Painter"]].map(([r,lb])=>(
                <button key={r} className={`btn btn-sm ${sendMech.role===r?"btn-primary":"btn-ghost"}`} style={{flex:1}}
                  onClick={()=>setSendMech(s=>({...s,role:r,msg:buildJobMsg(r,withTo(s.link,s.name,r),s.name)}))}>{lb}</button>
              ))}
            </div>
            {sendMech.contacts.length>0&&(
              <FD><FL label="Send to"/>
                <div style={{display:"flex",gap:8}}>
                  <select className="inp" style={{flex:1,minWidth:0}} value={sendMech.contactId}
                    onChange={e=>{
                      const c=sendMech.contacts.find(x=>x.id===e.target.value);
                      setSendMech(s=>c
                        ?{...s,contactId:c.id,name:c.name,phone:c.phone||"",role:c.role==="painter"?"painter":"mechanic",save:false,msg:buildJobMsg(c.role==="painter"?"painter":"mechanic",withTo(s.link,c.name,c.role==="painter"?"painter":"mechanic"),c.name)}
                        :{...s,contactId:"",name:"",phone:"",msg:buildJobMsg(s.role,s.link)});
                    }}>
                    <option value="">+ New person</option>
                    {sendMech.contacts.map(c=><option key={c.id} value={c.id}>{c.name} · {c.role==="painter"?"Painter":"Mechanic"}{c.phone?` · ${c.phone}`:""}</option>)}
                  </select>
                  {sendMech.contactId&&<button type="button" className="btn btn-ghost btn-sm" title="Remove this person from my contacts" style={{color:"var(--red)"}}
                    onClick={async()=>{
                      if(!window.confirm("Remove this person from your contacts?")) return;
                      await api.delete("workshop_contacts","id",sendMech.contactId).catch(()=>{});
                      setSendMech(s=>({...s,contactId:"",name:"",phone:"",contacts:s.contacts.filter(c=>c.id!==s.contactId),msg:buildJobMsg(s.role,s.link)}));
                    }}>🗑</button>}
                </div>
              </FD>
            )}
            <FG>
              <div><FL label="Name *"/>
                <input className="inp" value={sendMech.name} placeholder="e.g. John"
                  onChange={e=>setSendMech(s=>({...s,name:e.target.value,contactId:s.contactId&&s.contacts.find(c=>c.id===s.contactId)?.name===e.target.value?s.contactId:""}))}
                  onBlur={()=>setSendMech(s=>({...s,msg:buildJobMsg(s.role,withTo(s.link,s.name.trim(),s.role),s.name.trim())}))}/>
              </div>
              <div><FL label="WhatsApp number"/>
                <input className="inp" type="tel" value={sendMech.phone} onChange={e=>setSendMech(s=>({...s,phone:e.target.value}))} placeholder="e.g. 27821234567"/>
              </div>
            </FG>
            {(()=>{
              const prev=sends.find(x=>(x.name||"").trim().toLowerCase()===sendMech.name.trim().toLowerCase()&&sendMech.name.trim());
              return prev?<div style={{fontSize:12,color:"var(--green)",fontWeight:600,marginBottom:12}}>✓ Already sent to {prev.name} on {fmtDT(prev.sent_at)}. The same link is used again, so they can add new items to their reply.</div>:null;
            })()}
            {!sendMech.contactId&&sendMech.name.trim()&&sendMech.phone.trim()&&(
              <label style={{display:"flex",alignItems:"center",gap:8,fontSize:13,marginBottom:12,cursor:"pointer"}}>
                <input type="checkbox" checked={sendMech.save} onChange={e=>setSendMech(s=>({...s,save:e.target.checked}))} style={{accentColor:"var(--accent)"}}/>
                Save {sendMech.name.trim()} to my contacts for next time
              </label>
            )}
            <FD><FL label="Message (you can edit it)"/>
              <textarea className="inp" rows={9} value={sendMech.msg} onChange={e=>setSendMech(s=>({...s,msg:e.target.value}))} style={{resize:"vertical",fontSize:13,lineHeight:1.5}}/>
            </FD>
            <div style={{fontSize:11,color:"var(--text3)",marginBottom:12}}>The link already knows who it is for, so they do not type their name. It opens a page for this car only: details, photos, the inspection checklist and a price form. No customer details are shown.</div>
            <div style={{display:"flex",gap:10}}>
              <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{onSent();try{navigator.clipboard.writeText(sendMech.msg);setSendMech(s=>({...s,copied:true}));setTimeout(()=>setSendMech(s=>s&&({...s,copied:false})),1500);}catch{/* clipboard blocked */}}}>{sendMech.copied?"✓ Copied":"📋 Copy"}</button>
              <a className="btn btn-primary" style={{flex:2,textDecoration:"none",background:"#25D366",borderColor:"#25D366"}} target="_blank" rel="noreferrer"
                onClick={onSent}
                href={sendMech.phone.trim()?waLink(sendMech.phone,sendMech.msg):`https://wa.me/?text=${encodeURIComponent(sendMech.msg)}`}>💬 Send via WhatsApp</a>
            </div>
          </>)}
        </Overlay>
      )}

      {payFor&&(
        <Overlay wide onClose={()=>setPayFor(null)}>
          <MHead title="💼 Payment & balance" sub={payFor.name} onClose={()=>setPayFor(null)}/>
          <WsMechanicPayPage wsId={ownerWsId||wsId} wsProfile={wsProfile} wsLocked={wsLocked} focusName={payFor.name} focusRole={payFor.role} focusPhone={payFor.phone} embedded/>
        </Overlay>
      )}

      {newBooking&&(
        <Overlay onClose={()=>setNewBooking(null)}>
          <MHead title="🗓️ New Booking for this Vehicle" sub={`${job.vehicle_reg||job.id} · ${job.customer_name||"Customer"}`} onClose={()=>setNewBooking(null)}/>
          <div style={{background:"var(--surface2)",borderRadius:10,padding:12,marginBottom:14,border:"1px solid var(--border)",fontSize:13}}>
            <div style={{color:"var(--text3)",fontSize:11,fontWeight:700,textTransform:"uppercase",letterSpacing:".05em",marginBottom:6}}>Vehicle &amp; customer — from this job, no disc scan needed</div>
            <div>{[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")||"—"} {job.vehicle_reg&&<code style={{fontFamily:"DM Mono,monospace",marginLeft:6}}>{job.vehicle_reg}</code>}</div>
            <div style={{color:"var(--text2)",marginTop:2}}>{job.customer_name||"—"}{job.customer_phone?` · ${job.customer_phone}`:""}</div>
          </div>
          <FD>
            <FL label="What's this booking for? *"/>
            <textarea className="inp" rows={3} autoFocus placeholder="e.g. 30 000km service, brake noise, aircon check…"
              value={newBooking.complaint} onChange={e=>setNewBooking(b=>({...b,complaint:e.target.value}))} style={{resize:"vertical"}}/>
          </FD>
          <FD>
            <FL label="Preferred Date (optional)"/>
            <input className="inp" type="date" value={newBooking.preferred_date}
              onChange={e=>setNewBooking(b=>({...b,preferred_date:e.target.value}))}/>
          </FD>
          <div style={{display:"flex",gap:10,marginTop:18}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setNewBooking(null)}>Cancel</button>
            <button className="btn btn-primary" style={{flex:2}} disabled={!newBooking.complaint.trim()||savingBooking} onClick={submitNewBooking}>
              {savingBooking?"Saving…":"🗓️ Create Booking"}
            </button>
          </div>
        </Overlay>
      )}

      {buyoutModal&&(
        <Overlay onClose={()=>{setBuyoutModal(false);setBuyoutError("");}}>
          <MHead title="💰 Offer to Buy This Car Instead" sub={`${job.vehicle_reg||job.id} · ${job.customer_name||"Customer"}`} onClose={()=>{setBuyoutModal(false);setBuyoutError("");}}/>
          <div style={{background:"var(--surface2)",borderRadius:10,padding:12,marginBottom:14,border:"1px solid var(--border)",fontSize:13}}>
            <div>{[job.vehicle_year,job.vehicle_make,resolvedVehicleModel].filter(Boolean).join(" ")||"—"} {job.vehicle_reg&&<code style={{fontFamily:"DM Mono,monospace",marginLeft:6}}>{job.vehicle_reg}</code>}</div>
          </div>
          <FD>
            <FL label={`Model description${job.vehicle_make?` (after "${job.vehicle_make}")`:""}`}/>
            <input className="inp" autoFocus placeholder="e.g. E90 3 Series 320i" value={buyoutForm.model} onChange={e=>setBuyoutForm(f=>({...f,model:e.target.value}))}/>
          </FD>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <FD><FL label="Year"/><input className="inp" type="number" placeholder="e.g. 2011" value={buyoutForm.year} onChange={e=>setBuyoutForm(f=>({...f,year:e.target.value}))}/></FD>
            <FD><FL label="Mileage (km)"/><input className="inp" type="number" placeholder="e.g. 144555" value={buyoutForm.mileage} onChange={e=>setBuyoutForm(f=>({...f,mileage:e.target.value}))}/></FD>
          </div>
          <FD>
            <FL label="Offer price *"/>
            <input className="inp" type="number" placeholder="e.g. 45000" value={buyoutForm.price} onChange={e=>setBuyoutForm(f=>({...f,price:e.target.value}))}/>
          </FD>
          <FD>
            <FL label="Contact phone *"/>
            <input className="inp" type="tel" placeholder="e.g. 0821234567" value={buyoutForm.phone} onChange={e=>setBuyoutForm(f=>({...f,phone:e.target.value}))}/>
          </FD>
          <FD>
            <FL label="Notes (optional)"/>
            <textarea className="inp" rows={3} placeholder="Why the customer's selling, condition notes, etc." value={buyoutForm.notes} onChange={e=>setBuyoutForm(f=>({...f,notes:e.target.value}))} style={{resize:"vertical"}}/>
          </FD>
          <label style={{display:"flex",alignItems:"center",gap:8,marginBottom:14,fontSize:13,cursor:"pointer"}}>
            <input type="checkbox" checked={buyoutForm.forPartsOnly} onChange={e=>setBuyoutForm(f=>({...f,forPartsOnly:e.target.checked}))}/>
            🔧 For stripping only (parts/scrap — not a roadworthy resale)
          </label>
          {wsRole==="mechanic"&&(
            <div style={{fontSize:12,color:"var(--text3)",marginBottom:10}}>A main/manager will need to confirm this price before you offer it to the customer.</div>
          )}
          {buyoutError&&<div style={{fontSize:12,color:"var(--red)",marginBottom:10}}>{buyoutError}</div>}
          <div style={{display:"flex",gap:10,marginTop:8}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{setBuyoutModal(false);setBuyoutError("");}}>Cancel</button>
            <button className="btn btn-primary" style={{flex:2}} disabled={!buyoutForm.price||buyoutSubmitting} onClick={submitBuyout}>
              {buyoutSubmitting?"Saving…":"💰 Submit Offer"}
            </button>
          </div>
        </Overlay>
      )}

      {/* Move PIN prompt */}
      {movePinOpen&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.6)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div className="card" style={{width:"100%",maxWidth:320,padding:24,display:"flex",flexDirection:"column",gap:14}}>
            <div style={{fontWeight:700,fontSize:16,textAlign:"center"}}>🔒 Move Job — Enter PIN</div>
            <div style={{fontSize:13,color:"var(--text3)",textAlign:"center"}}>This action is restricted. Enter the Move PIN to continue.</div>
            <input className="inp" type="password" autoFocus value={movePinVal}
              onChange={e=>{setMovePinVal(e.target.value);setMovePinErr("");}}
              onKeyDown={e=>{ if(e.key==="Enter"){ if(movePinVal===wsProfile.move_pin){setMovePinOpen(false);setMoveModal(true);}else{setMovePinErr("Incorrect PIN");} } }}
              placeholder="Enter PIN" style={{textAlign:"center",fontSize:18,letterSpacing:4}}/>
            {movePinErr&&<div style={{color:"var(--red)",fontSize:13,textAlign:"center"}}>⚠ {movePinErr}</div>}
            <div style={{display:"flex",gap:8}}>
              <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setMovePinOpen(false)}>Cancel</button>
              <button className="btn btn-primary" style={{flex:1}} onClick={()=>{ if(movePinVal===wsProfile.move_pin){setMovePinOpen(false);setMoveModal(true);}else{setMovePinErr("Incorrect PIN");} }}>Unlock</button>
            </div>
          </div>
        </div>
      )}

      {moveModal&&(
        <MoveJobModal
          job={job}
          wsId={wsId}
          wsProfiles={wsProfiles}
          wsFriends={wsFriends}
          onAddFriend={onAddWsFriend}
          onRemoveFriend={onRemoveWsFriend}
          onMove={onMoveJob}
          onClose={()=>setMoveModal(false)}/>
      )}

      {/* Send to Supplier modal */}
      {supplierModal&&(
        <Overlay onClose={()=>setSupplierModal(false)}>
          <SupplierSendModal
            job={job} items={items} wsStock={wsStock} wsSuppliers={wsSuppliers} wsVehicles={wsVehicles} vehicles={vehicles} settings={settings}
            // Mechanics may compose and send the parts request (top half of this modal,
            // which never shows a price) but not the "Send History" section below it —
            // that's where returned quote prices and a "Create PO from Reply" shortcut
            // live, so it's kept empty/off for them rather than patched piecemeal.
            history={wsRole==="mechanic"?[]:wsSupplierRequests.filter(r=>r.job_id===job.id)}
            quotes={wsRole==="mechanic"?[]:wsSupplierQuotes.filter(q=>q.job_id===job.id)}
            sqReplies={wsRole==="mechanic"?[]:sqReplies}
            onLogSend={onSaveWsSupplierRequest?(data)=>{onSaveWsSupplierRequest(data);advanceJobStatus("In Progress");}:undefined}
            onDeleteSend={wsRole==="mechanic"?undefined:onDeleteWsSupplierRequest}
            onSaveQuote={wsRole==="mechanic"?undefined:onSaveWsSupplierQuote}
            onSaveItem={onSaveItem}
            onDeleteItem={onDeleteItem}
            onSaveWsStock={onSaveWsStock}
            onSaveWsSupplier={onSaveWsSupplier}
            onGenerateLink={onGenerateWsQuoteLink?(info,linkItems)=>onGenerateWsQuoteLink(info,linkItems).then(url=>{advanceJobStatus("In Progress");return url;}):undefined}
            onCreatePO={wsRole==="mechanic"?undefined:(onSaveWsPurchaseOrder?(poData)=>{onSaveWsPurchaseOrder(poData,poData.items||[]);advanceJobStatus("Ordered");setSupplierModal(false);if(onViewPurchaseOrders)onViewPurchaseOrders();}:undefined)}
            onClose={()=>setSupplierModal(false)}/>
        </Overlay>
      )}

      {createPoOpen&&onSaveWsPurchaseOrder&&(
        <WsCreatePoFromJobModal
          job={job}
          jobItems={items}
          wsSupplierQuotes={wsSupplierQuotes.filter(q=>q.job_id===job.id)}
          wsSupplierRequests={wsSupplierRequests}
          sqReplies={sqReplies.filter(r=>wsSupplierRequests.some(req=>req.id===r.request_id&&req.job_id===job.id))}
          wsSuppliers={wsSuppliers} settings={settings}
          onSave={async(...args)=>{const res=await onSaveWsPurchaseOrder(...args);advanceJobStatus("Ordered");return res;}}
          onViewPOs={onViewPurchaseOrders}
          onClose={()=>setCreatePoOpen(false)}/>
      )}

      {/* Licence Renewal modal */}
      {renewalModal&&onSaveWsLicenceRenewal&&(
        <LicenceRenewalModal
          job={job} vehicleRecord={vehicleRecord} settings={settings} wsId={wsId}
          onSave={async(rec)=>{ await onSaveWsLicenceRenewal(rec); setRenewalModal(false); }}
          onClose={()=>setRenewalModal(false)}/>
      )}

      {renewalDocsModal&&latestRenewal&&onUpdateWsLicenceRenewal&&(
        <RenewalDocsModal renewal={latestRenewal} viewer="workshop"
          onUpdate={onUpdateWsLicenceRenewal} onClose={()=>setRenewalDocsModal(false)}/>
      )}

      {/* Service Record History modal */}
      {serviceHistModal&&(
        <Overlay onClose={()=>setServiceHistModal(false)} wide>
          <MHead title={`📋 Service Record — ${job.vehicle_reg||job.vehicle_make||"Vehicle"}`} onClose={()=>setServiceHistModal(false)}/>

          {/* Vehicle summary */}
          <div style={{padding:"10px 14px",background:"var(--surface2)",borderRadius:10,marginBottom:14,fontSize:13,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
            <div>
              <div style={{fontWeight:700}}>{job.vehicle_reg} — {[job.vehicle_make,job.vehicle_model,job.vehicle_year&&`(${job.vehicle_year})`].filter(Boolean).join(" ")}</div>
              {job.vin&&<div style={{fontSize:11,color:"var(--text3)",fontFamily:"DM Mono,monospace",marginTop:2}}>VIN: {job.vin}</div>}
            </div>
            {!addingPastRecord&&(
              <button className="btn btn-ghost btn-sm" onClick={()=>{
                setPastRec({date_in:new Date().toISOString().slice(0,10),date_out:"",mileage:"",complaint:"",diagnosis:"",mechanic:"",notes:""});
                setAddingPastRecord(true);
              }}>+ Add Past Record</button>
            )}
          </div>

          {/* Add past record form */}
          {addingPastRecord&&(
            <div style={{border:"1px solid var(--accent)",borderRadius:10,padding:14,marginBottom:14,background:"rgba(var(--accent-rgb),.04)"}}>
              <div style={{fontWeight:700,fontSize:13,marginBottom:12}}>📝 Add Manual Service Record</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
                <div>
                  <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>DATE IN *</div>
                  <input className="inp" type="date" value={pastRec.date_in} onChange={e=>setPastRec(p=>({...p,date_in:e.target.value}))}/>
                </div>
                <div>
                  <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>DATE OUT</div>
                  <input className="inp" type="date" value={pastRec.date_out} onChange={e=>setPastRec(p=>({...p,date_out:e.target.value}))}/>
                </div>
                <div>
                  <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>MILEAGE (km)</div>
                  <input className="inp" type="number" min="0" value={pastRec.mileage} onChange={e=>setPastRec(p=>({...p,mileage:e.target.value}))} placeholder="e.g. 85000"/>
                </div>
                <div>
                  <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>MECHANIC</div>
                  <input className="inp" value={pastRec.mechanic} onChange={e=>setPastRec(p=>({...p,mechanic:e.target.value}))} placeholder="Name"/>
                </div>
              </div>
              <div style={{marginBottom:10}}>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>COMPLAINT / WORK DONE *</div>
                <textarea className="inp" rows={2} value={pastRec.complaint} onChange={e=>setPastRec(p=>({...p,complaint:e.target.value}))} placeholder="e.g. Oil service, brake pads replaced" style={{resize:"vertical"}}/>
              </div>
              <div style={{marginBottom:10}}>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>DIAGNOSIS / FINDINGS</div>
                <textarea className="inp" rows={2} value={pastRec.diagnosis} onChange={e=>setPastRec(p=>({...p,diagnosis:e.target.value}))} placeholder="Optional — what was found" style={{resize:"vertical"}}/>
              </div>
              <div style={{marginBottom:12}}>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,marginBottom:4}}>NOTES</div>
                <textarea className="inp" rows={2} value={pastRec.notes} onChange={e=>setPastRec(p=>({...p,notes:e.target.value}))} placeholder="Optional" style={{resize:"vertical"}}/>
              </div>
              <div style={{display:"flex",gap:8}}>
                <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setAddingPastRecord(false)}>Cancel</button>
                <button className="btn btn-primary" style={{flex:2}} disabled={savingPastRec||!pastRec.date_in||!pastRec.complaint.trim()} onClick={async()=>{
                  setSavingPastRec(true);
                  try{
                    await onSaveJob({
                      workshop_customer_id:job.workshop_customer_id||null,
                      workshop_vehicle_id:job.workshop_vehicle_id||null,
                      customer_name:job.customer_name||"",
                      customer_phone:job.customer_phone||"",
                      customer_email:job.customer_email||"",
                      vehicle_reg:job.vehicle_reg||"",
                      vehicle_make:job.vehicle_make||"",
                      vehicle_model:job.vehicle_model||"",
                      vehicle_year:job.vehicle_year||"",
                      vehicle_color:job.vehicle_color||"",
                      vin:job.vin||"",
                      engine_no:job.engine_no||"",
                      date_in:pastRec.date_in,
                      date_out:pastRec.date_out||null,
                      mileage:pastRec.mileage||"",
                      complaint:pastRec.complaint,
                      diagnosis:pastRec.diagnosis||"",
                      mechanic:pastRec.mechanic||"",
                      notes:pastRec.notes||"",
                      status:"Delivered",
                      is_backfilled:true,
                    });
                    setAddingPastRecord(false);
                    setPastRec({date_in:"",date_out:"",mileage:"",complaint:"",diagnosis:"",mechanic:"",notes:""});
                  }catch(e){alert("Save failed: "+e.message);}
                  setSavingPastRec(false);
                }}>
                  {savingPastRec?"Saving…":"✅ Save Record"}
                </button>
              </div>
            </div>
          )}

          {/* History list */}
          {vehicleHistory.length===0&&!addingPastRecord?(
            <div style={{textAlign:"center",padding:"32px 0",color:"var(--text3)",fontSize:14}}>
              <div style={{fontSize:32,marginBottom:8}}>🆕</div>
              First visit — no previous service records for this vehicle.
            </div>
          ):(
            vehicleHistory.length>0&&(
              <div>
                <div style={{fontSize:12,color:"var(--text3)",marginBottom:10,fontWeight:600}}>{vehicleHistory.length} previous visit{vehicleHistory.length!==1?"s":""}</div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  {vehicleHistory.map(j=>(
                    <div key={j.id} className={onOpenJob?"card-hover":undefined}
                      onClick={onOpenJob?()=>{setServiceHistModal(false);onOpenJob(j);}:undefined}
                      title={onOpenJob?"Open this job card":undefined}
                      style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden",cursor:onOpenJob?"pointer":"default"}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 12px",background:"var(--surface2)",borderBottom:"1px solid var(--border)"}}>
                        <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
                          <code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)"}}>{j.id}</code>
                          <span style={{fontWeight:700,fontSize:13}}>{j.date_in}</span>
                          {j.date_out&&j.status==="Delivered"&&<span style={{fontSize:11,color:"var(--text3)"}}>→ {j.date_out}</span>}
                          {j.mileage&&<span style={{fontSize:11,color:"var(--text3)"}}>🛣️ {Number(j.mileage).toLocaleString()} km</span>}
                          {j.mechanic&&<span style={{fontSize:11,color:"var(--text3)"}}>👷 {j.mechanic}</span>}
                        </div>
                        <span className="badge" style={{fontSize:11,flexShrink:0}}>{j.status}</span>
                      </div>
                      <div style={{padding:"10px 12px",display:"flex",flexDirection:"column",gap:6}}>
                        {j.complaint&&(
                          <div style={{fontSize:13}}>
                            <span style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".04em",marginRight:6}}>Complaint</span>
                            {j.complaint}
                          </div>
                        )}
                        {j.diagnosis&&(
                          <div style={{fontSize:13}}>
                            <span style={{fontSize:11,color:"var(--text3)",fontWeight:700,textTransform:"uppercase",letterSpacing:".04em",marginRight:6}}>Diagnosis</span>
                            {j.diagnosis}
                          </div>
                        )}
                        {j.notes&&(
                          <div style={{fontSize:12,color:"var(--text3)"}}>
                            <span style={{fontWeight:700,marginRight:6}}>Notes:</span>{j.notes.slice(0,120)}{j.notes.length>120?"…":""}
                          </div>
                        )}
                        {j.return_reason&&(
                          <div style={{fontSize:12,color:"var(--yellow)"}}>🔄 Return reason: {j.return_reason}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          )}
          <button className="btn btn-ghost" style={{width:"100%",marginTop:16}} onClick={()=>{setServiceHistModal(false);setAddingPastRecord(false);}}>Close</button>
        </Overlay>
      )}

      {/* ── No vehicle photos warning popup ── */}
      {photoWarnOpen&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.65)",zIndex:1200,display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div className="card" style={{width:"100%",maxWidth:360,padding:24,display:"flex",flexDirection:"column",gap:16}}>
            <div style={{textAlign:"center"}}>
              <div style={{fontSize:40,marginBottom:8}}>📸</div>
              <div style={{fontWeight:700,fontSize:16,marginBottom:6}}>No Vehicle Photos</div>
              <div style={{fontSize:13,color:"var(--text2)",lineHeight:1.55}}>
                <strong>{job.vehicle_reg||"This vehicle"}</strong> has no profile photos on record.
                Adding photos helps identify the vehicle and can be shared with the customer.
              </div>
            </div>
            <div style={{display:"flex",gap:10,marginTop:4}}>
              <button className="btn btn-ghost" style={{flex:1}}
                onClick={()=>setPhotoWarnOpen(false)}>
                Later
              </button>
              <button className="btn btn-primary" style={{flex:2,fontWeight:700}}
                onClick={()=>{setPhotoWarnOpen(false);setCarPopup(true);setEditPhotos(true);}}>
                📸 Add Photos Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// QUOTE APPROVAL MODAL
// ═══════════════════════════════════════════════════════════════
const DEFAULT_DEPOSIT_MSG = "💰 A deposit is required before we start any work on your vehicle. Please arrange payment once you approve this quote, then send us proof of payment to confirm your job slot.";

function QuoteApprovalModal({quote,job,items,settings,wsProfile={},onSaveWsProfile,onSend,onClose}) {
  const sym = curSym(settings.currency||getSettings().currency);
  const fmt = v=>`${sym}${(+v||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const [link, setLink] = useState(quote.confirm_token
    ? `${window.location.origin}${window.location.pathname}?wsq=${quote.confirm_token}`
    : null);
  const [sending, setSending] = useState(false);
  const [copied,  setCopied]  = useState(false);
  const initialDepositMsg = quote.deposit_message||wsProfile.deposit_message_template||DEFAULT_DEPOSIT_MSG;
  const [depositMsg, setDepositMsg] = useState(initialDepositMsg);
  const [savingTpl, setSavingTpl] = useState(false);
  // Tracks the deposit text the currently-live link/PDF was actually generated
  // with, so an unsaved edit can't be sent while the link still reflects the
  // old wording — Send/Preview stay disabled until Update-or-Save catches up.
  const [confirmedDepositMsg, setConfirmedDepositMsg] = useState(initialDepositMsg.trim());
  const depositDirty = depositMsg.trim()!==confirmedDepositMsg;

  const phone = job?.customer_phone||"";
  const shopName = settings.shop_name||"Workshop";
  const total = fmt(quote.total||0);
  const reg   = job?.vehicle_reg||"";

  const generate = async () => {
    setSending(true);
    try {
      const url = await onSend(depositMsg.trim());
      setLink(url);
      setConfirmedDepositMsg(depositMsg.trim());
    } catch(e) { alert("Failed to generate link: "+e.message); }
    setSending(false);
  };

  const saveAsDefault = async () => {
    if(!onSaveWsProfile) return;
    setSavingTpl(true);
    // saveWorkshopProfile already shows a success/failure toast — nothing more to do here.
    await onSaveWsProfile({deposit_message_template:depositMsg.trim()});
    setConfirmedDepositMsg(depositMsg.trim());
    setSavingTpl(false);
  };

  const copy = () => {
    navigator.clipboard.writeText(link).then(()=>{ setCopied(true); setTimeout(()=>setCopied(false),2000); });
  };

  const waMsg = `Hi${job?.customer_name?" "+job.customer_name:""},\n\n${shopName} has sent you a quotation for ${reg?"your vehicle "+reg+" ":""}totalling *${total}*.\n\n${depositMsg.trim()?depositMsg.trim()+"\n\n":""}Open the link to:\n• View all work items\n• Download the PDF\n• Approve or decline\n\n${link}`;

  const alreadySent = !!quote.confirm_token;

  return (
    <Overlay onClose={onClose}>
      <MHead title="📤 Send Quote for Approval" onClose={onClose}/>

      {/* Quote summary */}
      <div style={{padding:"12px 14px",background:"var(--surface2)",borderRadius:10,marginBottom:16,fontSize:13}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
          <div style={{fontWeight:700}}>📝 {quote.id}</div>
          <div style={{fontFamily:"Rajdhani,sans-serif",fontWeight:700,fontSize:18,color:"var(--accent)"}}>{total}</div>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",color:"var(--text3)"}}>
          {reg&&<span>🚗 {reg}</span>}
          {job?.vehicle_make&&<span>{job.vehicle_make} {job.vehicle_model||""}</span>}
          {(quote.quote_customer||job?.customer_name)&&<span>👤 {quote.quote_customer||job.customer_name}</span>}
          {phone&&<span>📞 {phone}</span>}
        </div>
        {items.length>0&&<div style={{marginTop:6,fontSize:11,color:"var(--text3)"}}>{items.length} line item{items.length!==1?"s":""}</div>}
      </div>

      {/* Status */}
      {alreadySent&&!link&&(
        <div style={{marginBottom:12,padding:"8px 12px",background:"rgba(251,191,36,.08)",border:"1px solid rgba(251,191,36,.3)",borderRadius:8,fontSize:12,color:"var(--yellow)"}}>
          ⚠️ A link was previously generated. Generating again will create a new token.
        </div>
      )}
      {quote.confirm_status==="confirmed"&&(
        <div style={{marginBottom:12,padding:"8px 12px",background:"rgba(52,211,153,.1)",border:"1px solid rgba(52,211,153,.3)",borderRadius:8,fontSize:12,color:"var(--green)"}}>
          ✅ Customer already approved this quote.
        </div>
      )}
      {quote.confirm_status==="declined"&&(
        <div style={{marginBottom:12,padding:"8px 12px",background:"rgba(239,68,68,.08)",border:"1px solid rgba(239,68,68,.3)",borderRadius:8,fontSize:12,color:"var(--red)"}}>
          ❌ Customer declined this quote.
        </div>
      )}

      {/* 1. Deposit / message to customer — sent alongside the quote PDF & link */}
      <div style={{marginBottom:16}}>
        <FL label="💰 Deposit / message to customer"/>
        <textarea className="inp" rows={3} value={depositMsg} onChange={e=>setDepositMsg(e.target.value)}
          placeholder="e.g. A 50% deposit is required before we start the job…"/>
        <div style={{fontSize:11,color:"var(--text3)",marginTop:6}}>Included in the WhatsApp message sent with the quote.</div>
      </div>

      {/* 2. Confirm the message: generate/update the link, and/or save it as the default */}
      {link ? (
        <div style={{display:"flex",gap:8,marginBottom:16}}>
          <button className="btn btn-ghost btn-sm" style={{flex:2}} onClick={generate} disabled={sending}>
            {sending?"⏳ Updating…":"🔄 Update message & regenerate link"}
          </button>
          {onSaveWsProfile&&(
            <button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={saveAsDefault} disabled={savingTpl}>
              {savingTpl?"⏳ Saving…":"💾 Save as default"}
            </button>
          )}
        </div>
      ) : (
        <div style={{marginBottom:16}}>
          <button className="btn btn-primary" style={{width:"100%",padding:14,fontSize:15,fontWeight:700}} onClick={generate} disabled={sending}>
            {sending?"⏳ Generating link…":"📤 Generate Approval Link"}
          </button>
          {onSaveWsProfile&&(
            <button className="btn btn-ghost btn-sm" style={{width:"100%",marginTop:8}} onClick={saveAsDefault} disabled={savingTpl}>
              {savingTpl?"⏳ Saving…":"💾 Save as default"}
            </button>
          )}
        </div>
      )}

      {/* 3. Approval link — copy, send via WhatsApp, preview */}
      {link && (
        <div>
          <div style={{fontSize:12,fontWeight:700,color:"var(--text3)",marginBottom:6}}>🔗 Approval link</div>
          <div style={{display:"flex",gap:8,marginBottom:12}}>
            <input readOnly value={link} className="inp" style={{fontFamily:"DM Mono,monospace",fontSize:11,flex:1,cursor:"text"}} onClick={e=>e.target.select()}/>
            <button className="btn btn-ghost btn-sm" style={{flexShrink:0}} onClick={copy}>{copied?"✅ Copied":"📋 Copy"}</button>
          </div>
          {depositDirty&&(
            <div style={{marginBottom:10,padding:"8px 12px",background:"rgba(251,191,36,.08)",border:"1px solid rgba(251,191,36,.3)",borderRadius:8,fontSize:12,color:"var(--yellow)"}}>
              ⚠️ Deposit message edited — click "Update message & regenerate link" or "Save as default" before sending.
            </div>
          )}
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {phone&&(depositDirty
              ? <span title="Update or save the deposit message first"
                  style={{flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"11px 14px",
                    background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,
                    color:"var(--text3)",fontWeight:700,fontSize:13,minWidth:120,opacity:.5,cursor:"not-allowed"}}>
                  <span style={{fontSize:18}}>📱</span> Send via WhatsApp
                </span>
              : <a href={waLink(phone,waMsg,settings.whatsapp_country_code)} target="_blank" rel="noreferrer"
                  style={{flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"11px 14px",
                    background:"rgba(37,211,102,.12)",border:"1px solid rgba(37,211,102,.3)",borderRadius:8,
                    color:"#25D366",fontWeight:700,fontSize:13,textDecoration:"none",minWidth:120}}>
                  <span style={{fontSize:18}}>📱</span> Send via WhatsApp
                </a>
            )}
            <button className="btn btn-ghost" style={{flex:1,minWidth:100,opacity:depositDirty?.5:1,cursor:depositDirty?"not-allowed":"pointer"}}
              onClick={()=>window.open(link,"_blank")} disabled={depositDirty}
              title={depositDirty?"Update or save the deposit message first":""}>🔗 Preview link</button>
          </div>
          <div style={{marginTop:10,fontSize:11,color:"var(--text3)",textAlign:"center"}}>Share this link with the customer. They can approve or decline without logging in.</div>
        </div>
      )}
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// JOB CARD LABEL MODAL
// ═══════════════════════════════════════════════════════════════
function JobCardLabelModal({job, settings, onClose}) {
  const shopName = settings?.shop_name||"Workshop";
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=88x88&data=${encodeURIComponent(String(job.id||""))}&format=png`;
  const vehicle = [job.vehicle_make,job.vehicle_model,job.vehicle_year].filter(Boolean).join(" ");

  const handlePrint = () => {
    const win = window.open("","_blank","width=500,height=420");
    if(!win) return;
    win.document.write(`<!DOCTYPE html><html><head><title>Job Card Label</title><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;background:#f3f4f6;font-family:Arial,sans-serif;gap:16px;padding:20px}
      .label{width:340px;border:2px solid #000;border-radius:8px;padding:12px 14px;display:flex;gap:12px;align-items:flex-start;background:#fff}
      .qr{width:88px;height:88px;flex-shrink:0}
      .reg{font-size:18px;font-weight:900;font-family:monospace;letter-spacing:2px;border:2px solid #000;padding:2px 8px;border-radius:4px;display:inline-block;margin-bottom:6px}
      .jobid{font-size:11px;font-family:monospace;color:#555;margin-bottom:2px}
      .shop{font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:#888;margin-bottom:4px}
      .row{font-size:11px;margin-bottom:2px;display:flex;gap:6px}
      .lbl{color:#666;flex-shrink:0}
      .val{font-weight:bold;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .complaint{font-size:10px;color:#333;margin-top:5px;border-top:1px dashed #ccc;padding-top:4px;overflow:hidden;max-height:24px;line-height:1.4}
      .print-btn{padding:10px 28px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;font-size:14px;font-weight:700;cursor:pointer;letter-spacing:.02em}
      @media print{body{background:#fff;min-height:auto;gap:0;padding:6mm}.print-btn{display:none}}
    </style></head><body>
      <button class="print-btn" onclick="window.print()">🖨️ Print / Save PDF</button>
      <div class="label">
        <img class="qr" src="${qr}" alt="QR"/>
        <div style="flex:1;min-width:0">
          <div class="jobid">JOB #${job.id||""}</div>
          <div class="shop">🔧 ${shopName}</div>
          <div class="reg">${job.vehicle_reg||"—"}</div>
          ${vehicle?`<div class="row"><span class="lbl">Vehicle:</span><span class="val">${vehicle}</span></div>`:""}
          <div class="row"><span class="lbl">Customer:</span><span class="val">${(job.customer_name||"—").replace(/</g,"&lt;")}</span></div>
          <div class="row"><span class="lbl">Phone:</span><span class="val">${job.customer_phone||"—"}</span></div>
          <div class="row"><span class="lbl">Date In:</span><span class="val">${job.date_in||"—"}</span></div>
          ${job.mechanic?`<div class="row"><span class="lbl">Mechanic:</span><span class="val">${job.mechanic}</span></div>`:""}
          ${job.complaint?`<div class="complaint">Complaint: ${(job.complaint||"").slice(0,100).replace(/</g,"&lt;")}</div>`:""}
        </div>
      </div>
    </body></html>`);
    win.document.close();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:420,padding:0,overflow:"hidden"}}>
        <div style={{padding:"11px 16px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div style={{fontWeight:700,fontSize:14}}>🏷️ Job Card Label</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>

        {/* Label preview */}
        <div style={{padding:20,display:"flex",justifyContent:"center",background:"var(--surface2)"}}>
          <div id="__job_label_print_root__" style={{width:340,border:"2px solid #000",borderRadius:8,padding:"12px 14px",display:"flex",gap:12,alignItems:"flex-start",background:"#fff",fontFamily:"Arial,sans-serif"}}>
            <img src={qr} alt="QR" style={{width:88,height:88,flexShrink:0,display:"block"}}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:11,fontFamily:"monospace",color:"#555",marginBottom:2}}>JOB #{job.id||""}</div>
              <div style={{fontSize:9,textTransform:"uppercase",letterSpacing:".08em",color:"#888",marginBottom:4}}>🔧 {shopName}</div>
              <div style={{fontSize:18,fontWeight:900,fontFamily:"monospace",letterSpacing:2,border:"2px solid #000",padding:"2px 8px",borderRadius:4,display:"inline-block",marginBottom:6,color:"#000"}}>{job.vehicle_reg||"—"}</div>
              {vehicle&&<div style={{fontSize:11,color:"#333",marginBottom:2}}><span style={{color:"#666"}}>Vehicle: </span><b>{vehicle}</b></div>}
              <div style={{fontSize:11,color:"#333",marginBottom:2}}><span style={{color:"#666"}}>Customer: </span><b>{job.customer_name||"—"}</b></div>
              <div style={{fontSize:11,color:"#333",marginBottom:2}}><span style={{color:"#666"}}>Phone: </span><b>{job.customer_phone||"—"}</b></div>
              <div style={{fontSize:11,color:"#333",marginBottom:2}}><span style={{color:"#666"}}>Date In: </span><b>{job.date_in||"—"}</b></div>
              {job.mechanic&&<div style={{fontSize:11,color:"#333",marginBottom:2}}><span style={{color:"#666"}}>Mechanic: </span><b>{job.mechanic}</b></div>}
              {job.complaint&&<div style={{fontSize:10,color:"#333",marginTop:5,borderTop:"1px dashed #ccc",paddingTop:4,lineHeight:1.4,overflow:"hidden",maxHeight:28}}>Complaint: {(job.complaint||"").slice(0,100)}</div>}
            </div>
          </div>
        </div>

        <div style={{padding:"12px 16px",borderTop:"1px solid var(--border)",display:"flex",gap:8,justifyContent:"flex-end"}}>
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
          <button className="btn btn-primary" onClick={handlePrint}>🖨️ Print / Save PDF</button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MOVE JOB MODAL
// ═══════════════════════════════════════════════════════════════
function MoveJobModal({job,wsId,wsProfiles=[],wsFriends=[],onAddFriend,onRemoveFriend,onMove,onClose}) {
  const [targetId,setTargetId]=useState("");
  const [search,setSearch]=useState("");
  const [saving,setSaving]=useState(false);
  const [addingId,setAddingId]=useState(null);

  const profileMap=Object.fromEntries(wsProfiles.map(p=>[String(p.id),p]));
  const friends=wsFriends
    .map(f=>({...f,profile:profileMap[String(f.friend_workshop_id)]}))
    .filter(f=>f.profile);

  const searchResults=search.trim()
    ? wsProfiles.filter(p=>
        String(p.id)!==String(wsId) &&
        !friends.some(f=>String(f.friend_workshop_id)===String(p.id)) &&
        `${p.name||""} ${p.city||""} ${p.country||""} ${p.id}`.toLowerCase().includes(search.trim().toLowerCase())
      ).slice(0,8)
    : [];

  const targetProfile=profileMap[targetId.trim()];

  const handleMove=async()=>{
    if(!targetId.trim()){alert("Select or enter the target Workshop ID");return;}
    const label=targetProfile?`${targetProfile.name||targetProfile.id} (${targetProfile.id})`:targetId.trim();
    if(!window.confirm(
      `Move job ${job.id} (${job.customer_name}) to workshop "${label}"?\n\nThis will also move all related quotes and invoices.`
    )) return;
    setSaving(true);
    try{
      await onMove(targetId.trim());
    }catch(e){ alert("Move failed: "+e.message); setSaving(false); }
  };

  const handleAddFriend=async(p)=>{
    if(!onAddFriend) return;
    setAddingId(p.id);
    try{ await onAddFriend(p.id); }
    catch(e){ alert("Could not add friend: "+e.message); }
    setAddingId(null);
  };

  return (
    <Overlay onClose={onClose}>
      <MHead title="🔀 Move Job to Another Workshop" onClose={onClose}/>
      <div style={{marginBottom:14,padding:"10px 14px",background:"var(--surface2)",borderRadius:8,fontSize:13}}>
        <div style={{fontWeight:700,marginBottom:4}}>{job.customer_name} · <code style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{job.id}</code></div>
        <div style={{color:"var(--text3)"}}>🚗 {job.vehicle_reg||"—"} · {job.date_in}</div>
      </div>

      {friends.length>0&&(
        <div style={{marginBottom:14}}>
          <FL label="⭐ My Workshop Friends"/>
          <div style={{display:"flex",flexDirection:"column",gap:6,marginTop:6}}>
            {friends.map(f=>(
              <div key={f.id}
                onClick={()=>setTargetId(String(f.friend_workshop_id))}
                style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"8px 12px",
                  borderRadius:8,cursor:"pointer",
                  border:`1.5px solid ${targetId.trim()===String(f.friend_workshop_id)?"var(--accent)":"var(--border)"}`,
                  background:targetId.trim()===String(f.friend_workshop_id)?"rgba(255,122,46,.08)":"var(--surface)"}}>
                <div style={{minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{f.profile.name||f.profile.id}</div>
                  <div style={{fontSize:11,color:"var(--text3)"}}>{[f.profile.city,f.profile.country].filter(Boolean).join(", ")||"—"}</div>
                </div>
                {onRemoveFriend&&<button onClick={e=>{e.stopPropagation();onRemoveFriend(f.id);}}
                  title="Remove from friends"
                  style={{flexShrink:0,background:"none",border:"none",color:"var(--text3)",cursor:"pointer",fontSize:16,padding:2}}>✕</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{marginBottom:14}}>
        <FL label="Find a Workshop"/>
        <input className="inp" value={search} onChange={e=>setSearch(e.target.value)}
          placeholder="Search by name, city or ID..."/>
        {search.trim()&&(
          <div style={{marginTop:6,border:"1px solid var(--border)",borderRadius:8,maxHeight:180,overflowY:"auto"}}>
            {searchResults.length===0
              ? <div style={{padding:12,fontSize:12,color:"var(--text3)"}}>No match</div>
              : searchResults.map(p=>(
                <div key={p.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"8px 12px",borderBottom:"1px solid var(--border)"}}>
                  <div onClick={()=>{setTargetId(String(p.id));setSearch("");}} style={{cursor:"pointer",minWidth:0,flex:1}}>
                    <div style={{fontWeight:600,fontSize:13}}>{p.name||p.id}</div>
                    <div style={{fontSize:11,color:"var(--text3)"}}>{[p.city,p.country].filter(Boolean).join(", ")||"—"} · <code style={{fontFamily:"DM Mono,monospace"}}>{p.id}</code></div>
                  </div>
                  {onAddFriend&&<button onClick={()=>handleAddFriend(p)} disabled={addingId===p.id}
                    className="btn btn-ghost btn-xs" style={{flexShrink:0,whiteSpace:"nowrap"}}>
                    {addingId===p.id?"...":"+ Friend"}
                  </button>}
                </div>
              ))
            }
          </div>
        )}
      </div>

      <div style={{marginBottom:16}}>
        <FL label="Target Workshop ID"/>
        <input className="inp" value={targetId} onChange={e=>setTargetId(e.target.value)}
          placeholder="e.g. WS-00123"
          style={{fontFamily:"DM Mono,monospace"}}/>
        <div style={{fontSize:11,color:"var(--text3)",marginTop:4}}>
          {targetProfile
            ? `→ ${targetProfile.name||targetProfile.id}${targetProfile.city?` · ${targetProfile.city}`:""}`
            : "The job, all job items, quotes and invoices will be reassigned to this workshop."}
        </div>
      </div>
      <div style={{display:"flex",gap:10}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn" style={{flex:2,background:"var(--yellow)",color:"#000",fontWeight:700}} onClick={handleMove} disabled={saving||!targetId.trim()}>
          {saving?"Moving...":"🔀 Confirm Move"}
        </button>
      </div>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// OCR CROP MODAL — draw selection on photo then run Tesseract
// ═══════════════════════════════════════════════════════════════
function OcrCropModal({imgSrc, field, wsId, onResult, onClose}) {
  const imgRef=useRef(null);
  const canvasRef=useRef(null);
  const dragRef=useRef(null);
  const [sel,setSel]=useState(null);
  const [scanning,setScanning]=useState(false);
  const [err,setErr]=useState(null);
  const [ocrRaw,setOcrRaw]=useState("");
  const [ocrResult,setOcrResult]=useState(null);
  const [autoFixes,setAutoFixes]=useState([]);
  const [memSuggestion,setMemSuggestion]=useState("");
  const [memData,setMemData]=useState({});
  const [zoom,setZoom]=useState(1);
  const [panMode,setPanMode]=useState(false);
  const [rotation,setRotation]=useState(0);
  const [rotatedSrc,setRotatedSrc]=useState(imgSrc);

  // Redraw image at current rotation angle
  useEffect(()=>{
    if(rotation===0){setRotatedSrc(imgSrc);return;}
    const img=new Image();
    img.onload=()=>{
      const rad=rotation*Math.PI/180;
      const cos=Math.abs(Math.cos(rad)), sin=Math.abs(Math.sin(rad));
      const w=img.width*cos+img.height*sin, h=img.width*sin+img.height*cos;
      const c=document.createElement("canvas"); c.width=w; c.height=h;
      const ctx=c.getContext("2d");
      ctx.translate(w/2,h/2); ctx.rotate(rad);
      ctx.drawImage(img,-img.width/2,-img.height/2);
      setRotatedSrc(c.toDataURL("image/jpeg",.95));
    };
    img.src=imgSrc;
  },[rotation,imgSrc]);

  // Resize canvas to match image after zoom or rotation change
  useEffect(()=>{
    requestAnimationFrame(()=>{
      const img=imgRef.current, c=canvasRef.current;
      if(img&&c&&img.complete&&img.naturalWidth){c.width=img.offsetWidth;c.height=img.offsetHeight;setSel(null);}
    });
  },[zoom,rotatedSrc]);

  // ── Correction memory (Supabase) ──────────────────────────────
  useEffect(()=>{
    if(!wsId) return;
    fetch(`${SUPABASE_URL}/rest/v1/ocr_corrections?workshop_id=eq.${wsId}&select=data`,
      {headers:{"apikey":SUPABASE_KEY,"Authorization":`Bearer ${SUPABASE_KEY}`}})
      .then(r=>r.ok?r.json():[])
      .then(rows=>{ if(rows[0]?.data) setMemData(rows[0].data); })
      .catch(()=>{});
  },[wsId]);

  const saveMem=(m)=>{
    setMemData(m);
    if(!wsId) return;
    fetch(`${SUPABASE_URL}/rest/v1/ocr_corrections`,{
      method:"POST",
      headers:{"apikey":SUPABASE_KEY,"Authorization":`Bearer ${SUPABASE_KEY}`,"Content-Type":"application/json","Prefer":"resolution=merge-duplicates"},
      body:JSON.stringify({workshop_id:wsId,data:m}),
    }).catch(()=>{});
  };

  const applyMem=(text)=>{
    const fc=memData[field]||{};
    let out=""; const fixes=[];
    for(let i=0;i<text.length;i++){
      const ch=text[i]; const opts=fc[ch];
      if(opts){
        const best=Object.entries(opts).sort((a,b)=>b[1]-a[1])[0];
        if(best&&best[1]>=2){out+=best[0];fixes.push({from:ch,to:best[0],count:best[1]});continue;}
      }
      out+=ch;
    }
    return{corrected:out,fixes};
  };

  const recordMem=(raw,final)=>{
    if(!raw||raw===final||raw.length!==final.length) return;
    const m={...memData}; if(!m[field]) m[field]={};
    for(let i=0;i<raw.length;i++){
      if(raw[i]!==final[i]){
        const from=raw[i],to=final[i];
        if(!m[field][from]) m[field][from]={};
        m[field][from][to]=(m[field][from][to]||0)+1;
      }
    }
    saveMem(m);
  };

  const clearFieldMem=()=>{ const m={...memData}; delete m[field]; saveMem(m); setAutoFixes([]); setMemSuggestion(""); };

  useEffect(()=>{
    const canvas=canvasRef.current; if(!canvas) return;
    const ctx=canvas.getContext("2d");
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(!sel) return;
    const x=Math.min(sel.x0,sel.x1),y=Math.min(sel.y0,sel.y1);
    const w=Math.abs(sel.x1-sel.x0),h=Math.abs(sel.y1-sel.y0);
    ctx.fillStyle="rgba(255,122,46,.15)";
    ctx.fillRect(x,y,w,h);
    ctx.strokeStyle="#ff7a2e";
    ctx.lineWidth=2.5;
    ctx.setLineDash([8,4]);
    ctx.strokeRect(x,y,w,h);
  },[sel]);

  // Scale 3x + Otsu binarization + auto-invert for Tesseract
  const enhance=(srcCanvas)=>{
    const scale=3;
    const dst=document.createElement("canvas");
    dst.width=srcCanvas.width*scale; dst.height=srcCanvas.height*scale;
    const ctx=dst.getContext("2d");
    ctx.drawImage(srcCanvas,0,0,dst.width,dst.height);
    const id=ctx.getImageData(0,0,dst.width,dst.height);
    const d=id.data;
    const n=d.length/4;
    // Build grayscale values + luminance histogram
    const grays=new Float32Array(n);
    const hist=new Int32Array(256);
    for(let i=0;i<n;i++){
      const j=i*4;
      const g=0.299*d[j]+0.587*d[j+1]+0.114*d[j+2];
      grays[i]=g; hist[Math.round(g)]++;
    }
    // Otsu: find threshold that maximises between-class variance
    let sum=0; for(let i=0;i<256;i++) sum+=i*hist[i];
    let sumB=0,wB=0,maxVar=0,thresh=128;
    for(let i=0;i<256;i++){
      wB+=hist[i]; if(!wB) continue;
      const wF=n-wB; if(!wF) break;
      sumB+=i*hist[i];
      const mB=sumB/wB, mF=(sum-sumB)/wF;
      const v=wB*wF*(mB-mF)*(mB-mF);
      if(v>maxVar){maxVar=v;thresh=i;}
    }
    // Binarize and count dark pixels
    let dark=0;
    for(let i=0;i<n;i++){
      const b=grays[i]<thresh?0:255;
      if(b===0) dark++;
      const j=i*4; d[j]=d[j+1]=d[j+2]=b; d[j+3]=255;
    }
    // If >55% dark, image is inverted (light text on dark bg) — flip it
    if(dark/n>0.55){
      for(let i=0;i<d.length;i+=4) d[i]=d[i+1]=d[i+2]=255-d[i];
    }
    ctx.putImageData(id,0,0);
    return dst;
  };

  const getXY=(e)=>{
    const rect=canvasRef.current.getBoundingClientRect();
    const pt=e.touches?e.touches[0]:e;
    return {x:pt.clientX-rect.left,y:pt.clientY-rect.top};
  };
  const onPD=(e)=>{ const p=getXY(e); dragRef.current=true; setSel({x0:p.x,y0:p.y,x1:p.x,y1:p.y}); };
  const onPM=(e)=>{ if(!dragRef.current) return; const p=getXY(e); setSel(s=>s?{...s,x1:p.x,y1:p.y}:s); };
  const onPU=()=>{ dragRef.current=false; };

  const doScan=async()=>{
    if(!sel) return;
    setScanning(true); setErr(null);
    try{
      const img=imgRef.current;
      const canvas=canvasRef.current;
      const sx=img.naturalWidth/canvas.width;
      const sy=img.naturalHeight/canvas.height;
      const x=Math.round(Math.min(sel.x0,sel.x1)*sx);
      const y=Math.round(Math.min(sel.y0,sel.y1)*sy);
      const w=Math.round(Math.abs(sel.x1-sel.x0)*sx);
      const h=Math.round(Math.abs(sel.y1-sel.y0)*sy);
      if(w<20||h<8) throw new Error("Selection too small — drag a bigger box");
      const crop=document.createElement("canvas");
      crop.width=w; crop.height=h;
      const el=new Image(); el.src=rotatedSrc;
      await new Promise(r=>{el.onload=r; if(el.complete)r();});
      crop.getContext("2d").drawImage(el,x,y,w,h,0,0,w,h);
      const enhanced=enhance(crop);
      const worker=await createWorker("eng");
      await worker.setParameters({
        tessedit_pageseg_mode:field==="vin"?"7":"8",
        tessedit_char_whitelist:field==="vin"?"0123456789ABCDEFGHJKLMNPRSTUVWXYZ":"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      });
      const {data:{text}}=await worker.recognize(enhanced.toDataURL("image/png"));
      await worker.terminate();
      let result="";
      if(field==="plate"){
        const stripped=text.replace(/[^A-Z0-9]/gi,"").toUpperCase();
        if(stripped.length>10) throw new Error(`Read ${stripped.length} chars — too many. Crop tighter: drag just under the plate digits/letters and avoid the badge or bottom text.`);
        result=stripped;
      } else {
        const c=text.replace(/[^A-HJ-NPR-Z0-9]/gi,"").toUpperCase();
        const m=c.match(/[A-HJ-NPR-Z0-9]{17}/i);
        result=m?m[0]:c.slice(0,17);
      }
      if(!result) throw new Error("No text found — try a tighter selection");
      setOcrRaw(result);
      const {corrected,fixes}=applyMem(result);
      setOcrResult(result);       // raw OCR in the editable field — user decides
      if(corrected!==result){ setAutoFixes(fixes); setMemSuggestion(corrected); }
      else { setAutoFixes([]); setMemSuggestion(""); }
    }catch(ex){ setErr(ex.message); }
    setScanning(false);
  };

  const btnBase={padding:"13px 0",borderRadius:10,fontSize:14,cursor:"pointer"};

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.92)",zIndex:9999,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"0 10px",overflowY:"auto"}}>
      <div style={{width:"100%",maxWidth:600}}>
        <div style={{color:"#fff",fontWeight:700,fontSize:15,marginBottom:10,textAlign:"center"}}>
          {field==="plate"?"🚗 Drag over the number plate":"🔢 Drag over the VIN number"}
        </div>
        {/* Rotation toolbar */}
        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}>
          <button onClick={()=>setRotation(r=>r-90)} title="-90°"
            style={{width:32,height:32,borderRadius:8,border:"1px solid rgba(255,255,255,.25)",background:"rgba(255,255,255,.08)",color:"#fff",fontSize:15,cursor:"pointer"}}>↺</button>
          <input type="range" min={-45} max={45} step={1} value={rotation}
            onChange={e=>setRotation(+e.target.value)}
            style={{flex:1,accentColor:"#ff7a2e",height:4,cursor:"pointer"}}/>
          <button onClick={()=>setRotation(r=>r+90)} title="+90°"
            style={{width:32,height:32,borderRadius:8,border:"1px solid rgba(255,255,255,.25)",background:"rgba(255,255,255,.08)",color:"#fff",fontSize:15,cursor:"pointer"}}>↻</button>
          <button onClick={()=>setRotation(0)}
            style={{minWidth:46,height:32,borderRadius:8,border:`1px solid ${rotation!==0?"rgba(255,122,46,.5)":"rgba(255,255,255,.15)"}`,background:rotation!==0?"rgba(255,122,46,.15)":"rgba(255,255,255,.06)",color:rotation!==0?"#ff7a2e":"rgba(255,255,255,.5)",fontSize:11,cursor:"pointer"}}>
            {rotation!==0?`${rotation}°`:"0°"}</button>
        </div>
        {/* Zoom toolbar */}
        <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginBottom:8}}>
          <button onClick={()=>setZoom(z=>Math.max(.5,+(z-.25).toFixed(2)))}
            style={{width:32,height:32,borderRadius:8,border:"1px solid rgba(255,255,255,.25)",background:"rgba(255,255,255,.08)",color:"#fff",fontSize:18,cursor:"pointer",lineHeight:1}}>−</button>
          <button onClick={()=>setZoom(1)}
            style={{minWidth:50,height:32,borderRadius:8,border:"1px solid rgba(255,255,255,.15)",background:"rgba(255,255,255,.06)",color:"rgba(255,255,255,.7)",fontSize:12,cursor:"pointer"}}>
            {Math.round(zoom*100)}%</button>
          <button onClick={()=>setZoom(z=>Math.min(4,+(z+.25).toFixed(2)))}
            style={{width:32,height:32,borderRadius:8,border:"1px solid rgba(255,255,255,.25)",background:"rgba(255,255,255,.08)",color:"#fff",fontSize:18,cursor:"pointer",lineHeight:1}}>+</button>
          {zoom>1&&(
            <button onClick={()=>setPanMode(p=>!p)}
              title={panMode?"Switch to draw mode — drag to select area":"Switch to pan mode — scroll the zoomed image"}
              style={{height:32,padding:"0 10px",borderRadius:8,border:`1px solid ${panMode?"#ff7a2e":"rgba(255,255,255,.25)"}`,background:panMode?"rgba(255,122,46,.2)":"rgba(255,255,255,.06)",color:panMode?"#ff7a2e":"rgba(255,255,255,.6)",fontSize:12,cursor:"pointer"}}>
              {panMode?"✋ Pan":"✏ Draw"}</button>
          )}
        </div>
        {/* Scrollable image + canvas */}
        <div style={{overflow:"auto",borderRadius:8,WebkitOverflowScrolling:"touch"}}>
          <div style={{position:"relative",userSelect:"none",width:`${zoom*100}%`}}>
            <img ref={imgRef} src={rotatedSrc} alt="" draggable={false} style={{width:"100%",display:"block",borderRadius:8}}
              onLoad={e=>{const c=canvasRef.current; if(c){c.width=e.target.offsetWidth;c.height=e.target.offsetHeight;}}}/>
            <canvas ref={canvasRef}
              style={{position:"absolute",inset:0,width:"100%",height:"100%",cursor:panMode?"grab":"crosshair",touchAction:"none",pointerEvents:panMode?"none":"auto"}}
              onMouseDown={onPD} onMouseMove={onPM} onMouseUp={onPU} onMouseLeave={onPU}
              onTouchStart={onPD} onTouchMove={onPM} onTouchEnd={onPU}/>
          </div>
        </div>
        {err&&<div style={{marginTop:8,color:"#f87171",fontSize:13,textAlign:"center",padding:"6px 10px",background:"rgba(248,113,113,.1)",borderRadius:8}}>{err}</div>}

        {ocrResult!==null?(
          <div style={{marginTop:14}}>
            <div style={{fontSize:12,color:"rgba(255,255,255,.55)",marginBottom:8,textAlign:"center"}}>
              Result — tap to correct if needed
            </div>
            {autoFixes.length>0&&memSuggestion&&(
              <div style={{display:"flex",gap:6,marginBottom:8,alignItems:"stretch"}}>
                <button onClick={()=>{setOcrResult(memSuggestion);setAutoFixes([]);setMemSuggestion("");}}
                  style={{flex:1,padding:"7px 12px",borderRadius:8,border:"1px solid rgba(255,122,46,.5)",background:"rgba(255,122,46,.12)",color:"rgba(255,122,46,1)",fontSize:12,cursor:"pointer",textAlign:"center"}}>
                  🧠 Memory suggests: <strong style={{fontFamily:"DM Mono,monospace",letterSpacing:1}}>{memSuggestion}</strong> ({autoFixes.map(f=>`${f.from}→${f.to}`).join(", ")}, {Math.min(...autoFixes.map(f=>f.count))}× seen) — tap to apply
                </button>
                <button onClick={clearFieldMem} title="Clear stored corrections for this field"
                  style={{padding:"7px 10px",borderRadius:8,border:"1px solid rgba(248,113,113,.4)",background:"rgba(248,113,113,.1)",color:"rgba(248,113,113,.8)",fontSize:13,cursor:"pointer"}}>🗑</button>
              </div>
            )}
            <input value={ocrResult} onChange={e=>setOcrResult(e.target.value.toUpperCase())}
              style={{width:"100%",padding:"12px 16px",fontSize:24,fontWeight:700,fontFamily:"DM Mono,monospace",
                textAlign:"center",background:"rgba(255,255,255,.1)",border:"2px solid #ff7a2e",
                borderRadius:10,color:"#fff",letterSpacing:3,boxSizing:"border-box"}}/>
            <div style={{display:"flex",gap:10,marginTop:10}}>
              <button style={{...btnBase,flex:1,border:"1px solid rgba(255,255,255,.2)",background:"rgba(255,255,255,.08)",color:"#fff"}}
                onClick={()=>{setOcrResult(null);setOcrRaw("");setAutoFixes([]);setMemSuggestion("");setSel(null);setErr(null);}}>🔄 Re-scan</button>
              <button style={{...btnBase,flex:2,border:"none",background:"#ff7a2e",color:"#fff",fontWeight:700,fontSize:16}}
                onClick={()=>{recordMem(ocrRaw,ocrResult);onResult(ocrResult);}} disabled={!ocrResult.trim()}>✅ Use This</button>
            </div>
          </div>
        ):(
          <div style={{display:"flex",gap:10,marginTop:14}}>
            <button style={{...btnBase,flex:1,border:"1px solid rgba(255,255,255,.2)",background:"rgba(255,255,255,.08)",color:"#fff"}}
              onClick={onClose}>✕ Cancel</button>
            <button style={{...btnBase,flex:2,border:"none",background:sel?"#ff7a2e":"rgba(255,122,46,.35)",color:"#fff",fontWeight:700,fontSize:15,cursor:sel?"pointer":"not-allowed"}}
              disabled={!sel||scanning} onClick={doScan}>
              {scanning?"⏳ Reading...":"📷 Read Text"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// WORKSHOP JOB MODAL — Create/Edit
// ═══════════════════════════════════════════════════════════════
function WorkshopJobModal({job, wsCustomers=[], wsVehicles=[], jobs=[], wsId=null, onSave, onReopenJob, onClose, t}) {
  const [f,setF]=useState({
    id:job.id||null,
    workshop_customer_id:job.workshop_customer_id||null,
    workshop_vehicle_id:job.workshop_vehicle_id||null,
    customer_name:job.customer_name||"",
    customer_phone:job.customer_phone||"", customer_email:job.customer_email||"",
    vehicle_reg:job.vehicle_reg||"", vehicle_make:job.vehicle_make||"",
    vehicle_model:job.vehicle_model||"", vehicle_year:job.vehicle_year||"",
    vehicle_color:job.vehicle_color||"", mileage:job.mileage||"",
    vin:job.vin||"", engine_no:job.engine_no||"", licence_disc_expiry:job.licence_disc_expiry||"",
    complaint:job.complaint||"", diagnosis:job.diagnosis||"",
    mechanic:job.mechanic||"", date_in:job.date_in||new Date().toISOString().slice(0,10),
    date_out:job.date_out||"", notes:job.notes||"", status:job.status||"Pending",
    return_reason:job.return_reason||"", parent_job_id:job.parent_job_id||null,
    photo_front:(()=>{ const v=wsVehicles.find(x=>x.id===job.workshop_vehicle_id); return v?.photo_front||""; })(),
    photo_rear: (()=>{ const v=wsVehicles.find(x=>x.id===job.workshop_vehicle_id); return v?.photo_rear ||""; })(),
    photo_side: (()=>{ const v=wsVehicles.find(x=>x.id===job.workshop_vehicle_id); return v?.photo_side ||""; })(),
  });
  const s=(k,v)=>setF(p=>({...p,[k]:v}));
  const [tab,setTab]=useState("vehicle");
  const [saving,setSaving]=useState(false);
  const [uploadProgress,setUploadProgress]=useState(null); // {current,total,name}
  const [custSearch,setCustSearch]=useState(job.customer_name||"");
  const [showCustDrop,setShowCustDrop]=useState(false);
  const [selCustomer,setSelCustomer]=useState(()=>wsCustomers.find(c=>c.id===job.workshop_customer_id)||null);
  const [selVehicle,setSelVehicle]=useState(()=>wsVehicles.find(v=>v.id===job.workshop_vehicle_id)||null);
  const [returnDialog,setReturnDialog]=useState(null); // {existingJobs,vehicle}
  const [returnReason,setReturnReason]=useState("");
  const [returnMode,setReturnMode]=useState("new");
  const [reopenJobId,setReopenJobId]=useState(null);
  const [ocrField,setOcrField]=useState(null); // 'plate' | 'vin' | null
  const [ocrCropImg,setOcrCropImg]=useState(null); // dataUrl while crop modal is open
  const plateOcrRef=useRef(null);
  const vinOcrRef=useRef(null);

  const handleOcrFile=async(e,field)=>{
    const file=e.target.files?.[0]; if(!file) return;
    e.target.value="";
    const dataUrl=await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=ev=>res(ev.target.result);fr.onerror=rej;fr.readAsDataURL(file);});
    setOcrField(field);
    setOcrCropImg(dataUrl);
  };

  const photoCount=[f.photo_front,f.photo_rear,f.photo_side].filter(Boolean).length;
  const canTakePhotos=!!(f.customer_name.trim()&&f.vehicle_reg.trim()&&f.mileage&&f.complaint.trim());
  const TABS=[{id:"customer",label:"👤 Customer"},{id:"vehicle",label:"🚗 Vehicle"},{id:"job",label:"🔧 Job"},{id:"photos",label:"📸 Photos"+(photoCount>0?" ("+photoCount+")":"")}];

  const filtCust=wsCustomers.filter(c=>{
    if(!custSearch.trim()) return true;
    const q=custSearch.toLowerCase();
    return `${c.name} ${c.phone||""} ${c.email||""}`.toLowerCase().includes(q);
  }).slice(0,8);

  const selectCustomer=(c)=>{
    setSelCustomer(c); setCustSearch(c.name); setShowCustDrop(false);
    s("customer_name",c.name); s("customer_phone",c.phone||""); s("customer_email",c.email||"");
    s("workshop_customer_id",c.id);
    // Only clear the vehicle link for new jobs — editing keeps the existing vehicle link
    if(!f.id){ setSelVehicle(null); s("workshop_vehicle_id",null); }
  };

  const selectVehicle=(v)=>{
    setSelVehicle(v);
    s("workshop_vehicle_id",v.id); s("vehicle_reg",v.reg||"");
    s("vehicle_make",v.make||""); s("vehicle_model",v.model||"");
    s("vehicle_year",v.year||""); s("vehicle_color",v.color||"");
    if(!f.id){
      const openJobs=jobs.filter(j=>j.status!=="Delivered"&&(j.workshop_vehicle_id===v.id||j.vehicle_reg===v.reg));
      if(openJobs.length>0){ setReturnDialog({existingJobs:openJobs,vehicle:v}); setReopenJobId(openJobs[0].id); }
    }
  };

  const custVehicles=selCustomer?wsVehicles.filter(v=>v.workshop_customer_id===selCustomer.id):[];
  const vehicleHistory=selVehicle?jobs.filter(j=>j.workshop_vehicle_id===selVehicle.id||j.vehicle_reg===selVehicle.reg).sort((a,b)=>new Date(b.date_in)-new Date(a.date_in)):[];

  // ── Return dialog ───────────────────────────────────────────
  if(returnDialog&&!f.id){
    return (
      <Overlay onClose={onClose} wide>
        <MHead title="🔄 Vehicle Return" onClose={onClose}/>
        <div style={{marginBottom:14,padding:12,background:"rgba(251,191,36,.08)",border:"1px solid rgba(251,191,36,.3)",borderRadius:10}}>
          <div style={{fontWeight:700,marginBottom:6}}>⚠️ {returnDialog.vehicle.reg} has {returnDialog.existingJobs.length} open job(s)</div>
          {returnDialog.existingJobs.map(j=>(
            <div key={j.id} style={{fontSize:12,color:"var(--text2)",marginBottom:3}}>
              <code style={{fontFamily:"DM Mono,monospace"}}>{j.id}</code> · <span style={{color:"var(--yellow)"}}>{j.status}</span> · {j.date_in}
              {j.complaint&&<span style={{marginLeft:6,color:"var(--text3)"}}>"{j.complaint.slice(0,50)}"</span>}
            </div>
          ))}
        </div>
        <div style={{marginBottom:14}}>
          <FL label="What would you like to do?"/>
          <div style={{display:"flex",gap:10,marginBottom:14}}>
            <button className={`btn ${returnMode==="new"?"btn-primary":"btn-ghost"}`} style={{flex:1}} onClick={()=>setReturnMode("new")}>📋 New Job Card</button>
            <button className={`btn ${returnMode==="reopen"?"btn-primary":"btn-ghost"}`} style={{flex:1}} onClick={()=>setReturnMode("reopen")}>🔄 Continue Existing</button>
          </div>
          {returnMode==="reopen"&&returnDialog.existingJobs.length>1&&(
            <div style={{marginBottom:12}}>
              <FL label="Select job to reopen"/>
              {returnDialog.existingJobs.map(j=>(
                <label key={j.id} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",border:"1px solid var(--border)",borderRadius:8,marginBottom:6,cursor:"pointer"}}>
                  <input type="radio" name="reopenJob" checked={reopenJobId===j.id} onChange={()=>setReopenJobId(j.id)}/>
                  <span style={{fontFamily:"DM Mono,monospace",fontSize:12}}>{j.id}</span>
                  <span style={{fontSize:12,color:"var(--text3)"}}>{j.status} · {j.date_in}</span>
                </label>
              ))}
            </div>
          )}
          <FL label="Return Reason *"/>
          <textarea className="inp" value={returnReason} onChange={e=>setReturnReason(e.target.value)}
            placeholder="e.g. Same issue recurred, customer not satisfied, part failed..." style={{minHeight:70}}/>
        </div>
        <div style={{display:"flex",gap:10,marginTop:14}}>
          <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setReturnDialog(null)}>← Back</button>
          <button className="btn btn-primary" style={{flex:2}} onClick={async()=>{
            if(!returnReason.trim()){alert("Return reason is required");return;}
            if(returnMode==="new"){
              onSave({...f,complaint:(f.complaint||"").trim()?f.complaint:returnReason.trim(),return_reason:returnReason,parent_job_id:returnDialog.existingJobs[0].id});
            } else {
              const ej=returnDialog.existingJobs.find(j=>j.id===reopenJobId)||returnDialog.existingJobs[0];
              await onReopenJob({...ej,status:"In Progress",return_reason:returnReason,mileage:f.mileage||ej.mileage,date_in:f.date_in});
            }
          }}>{returnMode==="new"?"📋 Create New Job":"🔄 Reopen Job"}</button>
        </div>
      </Overlay>
    );
  }

  return (
    <>
    <Overlay onClose={onClose} wide>
      <MHead title={f.id?"✏️ Edit Job Card":"🔧 New Job Card"} onClose={onClose}/>
      <div className="tabs" style={{marginBottom:18}}>
        {TABS.map(tb=>{
          const locked=tb.id==="photos"&&!canTakePhotos;
          return (
            <button key={tb.id}
              className={`tab ${tab===tb.id?"on":""}`}
              onClick={()=>locked?null:setTab(tb.id)}
              title={locked?"Fill in Customer, Vehicle plate, Mileage and Job complaint first":undefined}
              style={locked?{opacity:.35,cursor:"not-allowed",pointerEvents:"none"}:undefined}>
              {tb.label}{locked&&" 🔒"}
            </button>
          );
        })}
      </div>

      {tab==="customer"&&(
        <div>
          <FL label="Search Workshop Customer"/>
          <div style={{position:"relative",marginBottom:10}}>
            <input className="inp" value={custSearch}
              onChange={e=>{setCustSearch(e.target.value);setShowCustDrop(true);setSelCustomer(null);s("customer_name",e.target.value);s("workshop_customer_id",null);}}
              onFocus={()=>setShowCustDrop(true)} onBlur={()=>setTimeout(()=>setShowCustDrop(false),200)}
              placeholder="Type name or phone to search existing customers..."/>
            {showCustDrop&&custSearch.trim()&&(
              <div style={{position:"absolute",top:"100%",left:0,right:0,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:10,zIndex:200,maxHeight:180,overflowY:"auto",boxShadow:"0 8px 24px rgba(0,0,0,.2)"}}>
                {filtCust.length===0
                  ? <div style={{padding:12,color:"var(--text3)",fontSize:12}}>No match — fill fields below to create new</div>
                  : filtCust.map(c=>(
                      <div key={c.id} onMouseDown={()=>selectCustomer(c)}
                        style={{padding:"9px 14px",cursor:"pointer",borderBottom:"1px solid var(--border)"}}
                        onMouseEnter={e=>e.currentTarget.style.background="var(--surface2)"}
                        onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                        <div style={{fontWeight:600,fontSize:13}}>{c.name}</div>
                        {c.phone&&<div style={{fontSize:11,color:"var(--text3)"}}>{c.phone}</div>}
                      </div>
                    ))
                }
              </div>
            )}
          </div>
          {selCustomer&&<div style={{padding:"6px 12px",background:"rgba(52,211,153,.08)",border:"1px solid rgba(52,211,153,.2)",borderRadius:8,marginBottom:10,fontSize:12,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span>✅ Linked: {selCustomer.name}</span>
            <button className="btn btn-ghost btn-xs" style={{color:"var(--red)"}} onClick={()=>{setSelCustomer(null);setSelVehicle(null);setCustSearch(""); s("workshop_customer_id",null);}}>✕</button>
          </div>}
          <FG>
            <div><FL label="Name *"/><input className="inp" value={f.customer_name} onChange={e=>s("customer_name",e.target.value)} placeholder="Full name"/></div>
            <div><FL label={t.phone}/><input className="inp" type="tel" value={f.customer_phone} onChange={e=>s("customer_phone",e.target.value)} placeholder="+27..."/></div>
          </FG>
          <FD><FL label={t.email}/><input className="inp" type="email" value={f.customer_email} onChange={e=>s("customer_email",e.target.value)}/></FD>
        </div>
      )}

      {tab==="vehicle"&&(
        <div>
          {custVehicles.length>0&&(
            <div style={{marginBottom:14}}>
              <FL label="Customer's Saved Vehicles"/>
              <div style={{display:"flex",flexWrap:"wrap",gap:8,marginBottom:10}}>
                {custVehicles.map(v=>(
                  <button key={v.id}
                    className={`btn btn-sm ${selVehicle?.id===v.id?"btn-primary":"btn-ghost"}`}
                    onClick={()=>selectVehicle(v)}
                    style={{fontFamily:"DM Mono,monospace",fontWeight:700}}>
                    🚗 {v.reg}<span style={{fontWeight:400,fontSize:11,marginLeft:4}}>{v.make} {v.model}</span>
                  </button>
                ))}
              </div>
              <div style={{fontSize:11,color:"var(--text3)",marginBottom:8}}>— or enter manually below —</div>
            </div>
          )}
          {vehicleHistory.length>0&&(
            <div style={{marginBottom:14,padding:12,background:"var(--surface2)",borderRadius:10,border:"1px solid var(--border)"}}>
              <div style={{fontWeight:700,fontSize:12,marginBottom:8}}>📋 Service History — {vehicleHistory.length} job(s)</div>
              {vehicleHistory.slice(0,5).map(j=>(
                <div key={j.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:12,padding:"5px 0",borderBottom:"1px solid var(--border)"}}>
                  <div>
                    <code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{j.id}</code>
                    <span style={{marginLeft:6,color:"var(--text2)"}}>{j.complaint?.slice(0,40)||"—"}</span>
                  </div>
                  <div style={{display:"flex",gap:8,flexShrink:0,alignItems:"center"}}>
                    <span style={{color:"var(--text3)",fontSize:11}}>{j.date_in}</span>
                    <span className="badge" style={{fontSize:10}}>{j.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {/* hidden OCR file inputs */}
          <input ref={plateOcrRef} type="file" accept="image/*" style={{display:"none"}} onChange={e=>handleOcrFile(e,"plate")}/>
          <input ref={vinOcrRef} type="file" accept="image/*" style={{display:"none"}} onChange={e=>handleOcrFile(e,"vin")}/>
          {/* Mileage + Date In — critical at top */}
          <FG>
            <div>
              <FL label="🛣️ Current Mileage (km) *"/>
              <input className="inp" type="number" value={f.mileage} onChange={e=>s("mileage",e.target.value)}
                placeholder="e.g. 85000" style={{fontSize:16,fontWeight:700}}/>
            </div>
            <div><FL label={t.dateIn||"Date In"}/><input className="inp" type="date" value={f.date_in} onChange={e=>s("date_in",e.target.value)}/></div>
          </FG>
          <FG>
            <div>
              <FL label="🚗 Plate / Reg *"/>
              <div style={{display:"flex",gap:4}}>
                <input className="inp" value={f.vehicle_reg} onChange={e=>s("vehicle_reg",e.target.value.toUpperCase())} placeholder="GP 123-456" style={{flex:1,fontFamily:"DM Mono,monospace",fontWeight:700,letterSpacing:".05em"}}/>
                <button title="Scan number plate" className="btn btn-ghost" style={{padding:"0 10px",fontSize:18,flexShrink:0,border:"1px solid var(--border)"}} onClick={()=>plateOcrRef.current?.click()} disabled={!!ocrCropImg}>📷</button>
              </div>
            </div>
            <div><FL label={t.vehicleColor||"Color"}/><input className="inp" value={f.vehicle_color} onChange={e=>s("vehicle_color",e.target.value)} placeholder="White, Black..."/></div>
          </FG>
          <FG cols="1fr 1fr 1fr">
            <div><FL label={t.make}/><input className="inp" value={f.vehicle_make} onChange={e=>s("vehicle_make",e.target.value)} placeholder="GWM, Toyota..."/></div>
            <div><FL label={t.model}/><input className="inp" value={f.vehicle_model} onChange={e=>s("vehicle_model",e.target.value)} placeholder="P-Series..."/></div>
            <div><FL label="Year"/><input className="inp" type="number" value={f.vehicle_year} onChange={e=>s("vehicle_year",e.target.value)} placeholder="2022"/></div>
          </FG>
          <FG>
            <div>
              <FL label="VIN"/>
              <div style={{display:"flex",gap:4}}>
                <input className="inp" value={f.vin} onChange={e=>s("vin",e.target.value.toUpperCase())} placeholder="17-char VIN..." style={{flex:1,fontFamily:"DM Mono,monospace",fontSize:12}}/>
                <button title="Scan VIN from body" className="btn btn-ghost" style={{padding:"0 10px",fontSize:18,flexShrink:0,border:"1px solid var(--border)"}} onClick={()=>vinOcrRef.current?.click()} disabled={!!ocrCropImg}>📷</button>
              </div>
              {f.vin&&(
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:5}}>
                  <a href="https://7zap.com/en/vin-decoder/" target="_blank" rel="noopener noreferrer"
                    onClick={()=>navigator.clipboard.writeText(f.vin)}
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(96,165,250,.15)",color:"var(--blue)",border:"1px solid rgba(96,165,250,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    7zap
                  </a>
                  {isChineseVin(f.vin)&&<a href={CHINACARMART_URL} target="_blank" rel="noopener noreferrer"
                    onClick={()=>navigator.clipboard.writeText(f.vin)}
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(220,38,38,.12)",color:"#dc2626",border:"1px solid rgba(220,38,38,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    ChinaCarMart
                  </a>}
                  <a href={`https://www.megazip.net/search?q=${encodeURIComponent(f.vin)}`} target="_blank" rel="noopener noreferrer"
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(244,63,94,.12)",color:"#f43f5e",border:"1px solid rgba(244,63,94,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    Megazip
                  </a>
                  <a href={`https://www.realoem.com/bmw/enUS/select?vin=${encodeURIComponent(f.vin)}`} target="_blank" rel="noopener noreferrer"
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(52,211,153,.12)",color:"var(--green)",border:"1px solid rgba(52,211,153,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    RealOEM
                  </a>
                  <a href={`https://www.vindecoderz.com/EN/check-lookup/${encodeURIComponent(f.vin)}`} target="_blank" rel="noopener noreferrer"
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(251,191,36,.12)",color:"var(--yellow)",border:"1px solid rgba(251,191,36,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    VinDecoderz
                  </a>
                  <a href={`https://decodethis.com/web/vin/${encodeURIComponent(f.vin)}`} target="_blank" rel="noopener noreferrer"
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(167,139,250,.12)",color:"#a78bfa",border:"1px solid rgba(167,139,250,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    DecodeThis
                  </a>
                  <button onClick={()=>{navigator.clipboard.writeText(f.vin);alert(`VIN copied to clipboard:\n\n${f.vin}\n\nPaste it into the VIN field on WolfOil.`);window.open("https://za.wolfoil.com/en-us/oil-finder","_blank");}}
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(255,122,46,.12)",color:"#ff7a2e",border:"1px solid rgba(255,122,46,.3)",borderRadius:5,cursor:"pointer",whiteSpace:"nowrap"}}>
                    WolfOil 📋
                  </button>
                  <a href="https://willard.co.za/battery-selection-tool/" target="_blank" rel="noopener noreferrer"
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(220,38,38,.12)",color:"#ef4444",border:"1px solid rgba(220,38,38,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    Willard 🔋
                  </a>
                  <a href="https://www.varta-automotive.com/battery-finder" target="_blank" rel="noopener noreferrer"
                    style={{fontSize:11,padding:"2px 8px",background:"rgba(99,102,241,.12)",color:"#6366f1",border:"1px solid rgba(99,102,241,.3)",borderRadius:5,textDecoration:"none",whiteSpace:"nowrap"}}>
                    VARTA 🔋
                  </a>
                </div>
              )}
            </div>
            <div><FL label="Engine No."/><input className="inp" value={f.engine_no} onChange={e=>s("engine_no",e.target.value.toUpperCase())} placeholder="Engine number..." style={{fontFamily:"DM Mono,monospace",fontSize:12}}/></div>
          </FG>
          <FD>
            <FL label="🗓️ Licence Disc Expiry"/>
            <input className="inp" type="date" value={f.licence_disc_expiry} onChange={e=>s("licence_disc_expiry",e.target.value)}/>
            {f.licence_disc_expiry&&(
              <div style={{marginTop:4,fontSize:12,fontWeight:600,color:new Date(f.licence_disc_expiry)<new Date()?"var(--red)":"var(--green)"}}>
                {new Date(f.licence_disc_expiry)<new Date()?"⚠️ EXPIRED":"✅ Valid"}
              </div>
            )}
          </FD>
        </div>
      )}

      {tab==="job"&&(
        <div>
          {/* Return reason — shown prominently if this is a return */}
          {f.parent_job_id&&(
            <div style={{marginBottom:14,padding:10,background:"rgba(251,191,36,.08)",border:"1px solid rgba(251,191,36,.3)",borderRadius:10,fontSize:13}}>
              🔄 <strong>Return Job</strong> — ref: <code style={{fontFamily:"DM Mono,monospace",fontSize:11}}>{f.parent_job_id}</code>
              <div style={{marginTop:8}}><FL label="Return Reason *"/>
                <textarea className="inp" value={f.return_reason} onChange={e=>s("return_reason",e.target.value)}
                  placeholder="Why did the car come back? e.g. Same noise still present..." style={{minHeight:60}}/>
              </div>
            </div>
          )}
          {/* Main job — what needs to be done */}
          <FD><FL label="🔧 Main Job / Customer Complaint *"/>
            <textarea className="inp" value={f.complaint} onChange={e=>s("complaint",e.target.value)}
              placeholder="What does the customer want done? e.g. Engine overheating, brake noise, service due..." style={{minHeight:80,fontWeight:500}}/>
          </FD>
          <FG>
            <div><FL label={t.mechanic||"Mechanic"}/><input className="inp" value={f.mechanic} onChange={e=>s("mechanic",e.target.value)} placeholder="Assign mechanic..."/></div>
            <div><FL label="Status"/>
              <select className="inp" value={f.status} onChange={e=>s("status",e.target.value)}>
                {["Pending","Checkup","In Progress","Quoting","Ordered","Done","Delivered"].map(st=><option key={st}>{st}</option>)}
              </select>
            </div>
          </FG>
          <FD><FL label={t.diagnosis||"Diagnosis / Work Done"}/><textarea className="inp" value={f.diagnosis} onChange={e=>s("diagnosis",e.target.value)} placeholder="Mechanic findings and work performed..." style={{minHeight:70}}/></FD>
          <FG>
            <div><FL label={t.dateOut||"Expected Date Out"}/><input className="inp" type="date" value={f.date_out} onChange={e=>s("date_out",e.target.value)}/></div>
          </FG>
          <FD><FL label={t.notes||"Notes"}/><textarea className="inp" value={f.notes} onChange={e=>s("notes",e.target.value)} placeholder="Internal notes..." style={{minHeight:50}}/></FD>
        </div>
      )}

      {tab==="photos"&&(
        <div>
          <div style={{fontSize:12,color:"var(--text3)",marginBottom:14}}>
            Capture condition photos before work starts. Photos will be saved to the vehicle record after the job is saved.
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:12}}>
            <JobPhotoSlot label="Front"  value={f.photo_front} onChange={v=>s("photo_front",v)} reg={f.vehicle_reg}/>
            <JobPhotoSlot label="Side"   value={f.photo_side}  onChange={v=>s("photo_side",v)}  reg={f.vehicle_reg}/>
            <JobPhotoSlot label="Rear"   value={f.photo_rear}  onChange={v=>s("photo_rear",v)}  reg={f.vehicle_reg}/>
          </div>
          {photoCount>0&&(
            <div style={{marginTop:10,fontSize:12,color:"var(--green)"}}>
              ✅ {photoCount} photo{photoCount!==1?"s":""} captured — will upload when you save the job
            </div>
          )}
        </div>
      )}

      <div style={{display:"flex",gap:10,marginTop:18}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose} disabled={saving}>{t.cancel}</button>
        <button className="btn btn-primary" style={{flex:2}} disabled={saving} onClick={async()=>{
          if(!f.customer_name.trim()){alert("Customer name required — go to Customer tab");setTab("customer");return;}
          if(!f.vehicle_reg.trim()){alert("Vehicle plate required — go to Vehicle tab");setTab("vehicle");return;}
          if(!f.mileage){alert("Mileage required — go to Vehicle tab");setTab("vehicle");return;}
          if(!f.complaint.trim()){alert("Main job / complaint required — go to Job tab");setTab("job");return;}
          if(f.parent_job_id&&!f.return_reason.trim()){alert("Return reason required for return jobs — go to Job tab");setTab("job");return;}
          setSaving(true); setUploadProgress(null);
          try{ await onSave(f, prog=>setUploadProgress(prog)); }
          catch(e){ alert("Save failed: "+e.message); setSaving(false); setUploadProgress(null); }
        }}>
          {saving
            ? uploadProgress
              ? `📤 Uploading ${uploadProgress.name} (${uploadProgress.current}/${uploadProgress.total})...`
              : "💾 Saving..."
            : `💾 ${t.save}`}
        </button>
      </div>
    </Overlay>

    {ocrCropImg&&(
      <OcrCropModal imgSrc={ocrCropImg} field={ocrField} wsId={wsId}
        onResult={(text)=>{ if(ocrField==="plate") s("vehicle_reg",text); else s("vin",text); setOcrCropImg(null); setOcrField(null); }}
        onClose={()=>{ setOcrCropImg(null); setOcrField(null); }}/>
    )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// JOB PHOTO SLOT — capture front/side/rear on job card creation
// ═══════════════════════════════════════════════════════════════
function JobPhotoSlot({label, value, onChange, reg}) {
  const camRef  = useRef(null);
  const fileRef = useRef(null);
  const [browsing,      setBrowsing]      = useState(false);
  const [drivePhotos,   setDrivePhotos]   = useState(null);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [error,         setError]         = useState(null);

  const plate = (reg||"").replace(/\s/g,"").toUpperCase();

  const getScriptUrl = () =>
    (window._VEHICLE_SCRIPT_URL && window._VEHICLE_SCRIPT_URL.trim()) ||
    (window._APPS_SCRIPT_URL    && window._APPS_SCRIPT_URL.trim())    || "";

  const handleFile = (e) => {
    const file = e.target.files?.[0]; if(!file) return;
    const fr = new FileReader();
    fr.onload = ev => onChange(ev.target.result);
    fr.readAsDataURL(file);
    e.target.value = "";
  };

  const handlePaste = async (e) => {
    e.stopPropagation();
    try{
      const items = await navigator.clipboard.read();
      let found = false;
      for(const item of items){
        const imgType = item.types.find(t=>t.startsWith("image/"));
        if(!imgType) continue;
        found = true;
        const blob = await item.getType(imgType);
        const fr = new FileReader();
        fr.onload = ev => onChange(ev.target.result);
        fr.readAsDataURL(blob);
      }
      if(!found) setError("No image in clipboard — copy an image first.");
    }catch(e){
      setError("Clipboard access denied — allow it in your browser.");
    }
  };

  const openBrowse = async () => {
    const SCRIPT_URL = getScriptUrl();
    if (!SCRIPT_URL) { setError("⚙️ Set Vehicle Script URL in Settings first"); return; }
    if (!plate) { setError("Enter vehicle reg first"); return; }
    setBrowsing(true);
    if (drivePhotos === null) {
      setBrowseLoading(true);
      try {
        const resp = await fetch(SCRIPT_URL, { method:"POST", body:JSON.stringify({action:"listPhotos", plate}) });
        const result = await resp.json();
        if (result.success) setDrivePhotos(result.photos || []);
        else throw new Error(result.error || "Could not list photos");
      } catch(e) { setError("❌ " + e.message); setBrowsing(false); }
      setBrowseLoading(false);
    }
  };

  return (
    <div>
      <div onClick={()=>fileRef.current?.click()} style={{
        border:`2px dashed ${value?"var(--green)":"var(--border)"}`,
        borderRadius:10, cursor:"pointer",
        background:value?"var(--surface)":"var(--surface2)",
        aspectRatio:"4/3", overflow:"hidden", position:"relative",
        display:"flex", alignItems:"center", justifyContent:"center",
        transition:"border-color .15s",
      }}>
        <input ref={camRef}  type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={handleFile}/>
        <input ref={fileRef} type="file" style={{display:"none"}} onChange={handleFile}/>
        {value
          ? (value.startsWith("data:")
              ? <img src={value} alt={label} style={{width:"100%",height:"100%",objectFit:"cover"}}/>
              : <DriveImg url={value} alt={label} style={{width:"100%",height:"100%",objectFit:"cover"}}/>)
          : <div style={{textAlign:"center",color:"var(--text3)",padding:8}}>
              <div style={{fontSize:22,marginBottom:4}}>🖼️</div>
              <div style={{fontSize:11,fontWeight:600,marginBottom:2}}>{label}</div>
              <div style={{fontSize:10}}>Tap to choose</div>
            </div>
        }
      </div>
      <div style={{display:"flex",gap:4,marginTop:5}}>
        <button className="btn btn-ghost btn-xs"
          style={{flex:1,padding:"4px 2px",fontSize:10,display:"flex",flexDirection:"column",alignItems:"center",gap:1}}
          onClick={e=>{e.stopPropagation();camRef.current?.click();}}>
          <span style={{fontSize:13}}>📷</span><span>Camera</span>
        </button>
        <button className="btn btn-ghost btn-xs"
          style={{flex:1,padding:"4px 2px",fontSize:10,display:"flex",flexDirection:"column",alignItems:"center",gap:1}}
          onClick={e=>{e.stopPropagation();fileRef.current?.click();}}>
          <span style={{fontSize:13}}>🖼️</span><span>Files</span>
        </button>
        <button className="btn btn-ghost btn-xs"
          style={{flex:1,padding:"4px 2px",fontSize:10,display:"flex",flexDirection:"column",alignItems:"center",gap:1,
            color:"var(--blue)",opacity:plate?1:0.4}}
          title={plate?`Browse Drive: ${plate}`:"Enter vehicle reg first"}
          onClick={e=>{e.stopPropagation();openBrowse();}}>
          <span style={{fontSize:13}}>☁️</span><span>Drive</span>
        </button>
        <button className="btn btn-ghost btn-xs"
          style={{flex:1,padding:"4px 2px",fontSize:10,display:"flex",flexDirection:"column",alignItems:"center",gap:1}}
          title="Paste image from clipboard"
          onClick={handlePaste}>
          <span style={{fontSize:13}}>📋</span><span>Paste</span>
        </button>
        {value&&(
          <button className="btn btn-ghost btn-xs"
            style={{padding:"4px 6px",fontSize:10,color:"var(--red)"}}
            onClick={e=>{e.stopPropagation();onChange("");}}>✕</button>
        )}
      </div>
      {error && <div style={{fontSize:10,color:"var(--red)",marginTop:3}}>{error}</div>}

      {/* Drive photo picker */}
      {browsing && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:9999,display:"flex",alignItems:"flex-end",justifyContent:"center"}}
          onClick={()=>setBrowsing(false)}>
          <div style={{background:"var(--surface)",borderRadius:"12px 12px 0 0",padding:16,width:"100%",maxWidth:600,maxHeight:"75vh",overflowY:"auto"}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
              <div style={{fontWeight:700,fontSize:14}}>☁️ Drive — {plate}</div>
              <button className="btn btn-ghost btn-sm" onClick={()=>setBrowsing(false)}>✕</button>
            </div>
            {browseLoading
              ? <div style={{textAlign:"center",padding:20,color:"var(--text3)"}}>Loading photos...</div>
              : drivePhotos && drivePhotos.length===0
                ? <div style={{textAlign:"center",padding:20,color:"var(--text3)"}}>No photos found for {plate}</div>
                : <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8}}>
                    {(drivePhotos||[]).map(p=>(
                      <div key={p.id} style={{aspectRatio:"1",borderRadius:8,overflow:"hidden",cursor:"pointer",border:"2px solid transparent"}}
                        onClick={()=>{ onChange(p.url); setBrowsing(false); }}>
                        <DriveImg url={p.url} alt={p.name} style={{width:"100%",height:"100%",objectFit:"cover"}}/>
                      </div>
                    ))}
                  </div>
            }
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// WORKSHOP ITEM MODAL — Add Part or Labour (uses workshop stock)
// ═══════════════════════════════════════════════════════════════
// ═══════════════ ADD COMBO MODAL ═══════════════
// Pick a service combo (e.g. Oil Service) → adds the labour line + all bundled
// parts to the job in one click. Part prices resolve live from workshop stock.
function WorkshopComboModal({wsServices=[], wsStock=[], wsId=null, defaultMarkupPct=0, onSaveService, onDeleteService, onAdd, onClose}) {
  const combos=wsServices.filter(s=>parseComboItems(s).length>0);
  const [selected,setSelected]=useState(null);   // the chosen service
  const [lines,setLines]=useState([]);           // preview lines
  const [saving,setSaving]=useState(false);
  const [search,setSearch]=useState("");
  const [editor,setEditor]=useState(null);       // WsServiceModal: {item:null}=new combo, {item:svc}=edit
  const [pendingPick,setPendingPick]=useState(null); // name of just-saved combo to auto-open
  // Fresh stock from DB so combo lines price correctly even for parts created moments ago
  const [liveStock,setLiveStock]=useState(null);
  useEffect(()=>{
    let dead=false;
    api.fresh("workshop_stock",`select=*&order=name.asc${wsId?`&workshop_id=eq.${wsId}`:""}`)
      .then(d=>{ if(!dead&&Array.isArray(d)) setLiveStock(d); })
      .catch(()=>{});
    return ()=>{dead=true;};
  },[wsId]);
  const stockList=liveStock||wsStock;

  const priceFor=(c)=>{
    const st=c.ws_stock_id?stockList.find(s=>String(s.id)===String(c.ws_stock_id)):null;
    const cost=+(st?.unit_cost||0);
    const listPrice=+(st?.unit_price||0)||(+c.unit_price||0);
    if(st&&cost>0&&defaultMarkupPct>0) return {st,cost,markup:defaultMarkupPct,price:+(cost*(1+defaultMarkupPct/100)).toFixed(2)};
    if(st&&cost>0){const mp=listPrice>0?+((listPrice/cost-1)*100).toFixed(1):0;return {st,cost,markup:mp,price:listPrice||cost};}
    return {st,cost:0,markup:defaultMarkupPct,price:listPrice};
  };

  const pickCombo=(svc)=>{
    const rate=+(svc.default_price||svc.price||svc.rate||0);
    const partLines=parseComboItems(svc).map((c,i)=>{
      const {st,cost,markup,price}=priceFor(c);
      return {key:`p${i}`, checked:true, type:"part", description:c.name,
        part_sku:c.sku||st?.sku||"", ws_stock_id:st?.id||null,
        qty:+c.qty||1, unit_price:price, cost_price:cost, markup_pct:markup,
        stockQty:st?(+st.qty||0):null};
    });
    const labourLine={key:"labour", checked:rate>0, type:"labour", description:svc.name,
      part_sku:"", ws_stock_id:null, qty:1, unit_price:rate, cost_price:0, markup_pct:0, stockQty:null};
    setLines([labourLine,...partLines]);
    setSelected(svc);
  };

  // After creating a combo in the inline service editor, auto-open its preview
  // once the refreshed wsServices prop arrives.
  useEffect(()=>{
    if(!pendingPick) return;
    const svc=combos.find(s=>(s.name||"").toLowerCase()===pendingPick.toLowerCase());
    if(svc){ setPendingPick(null); pickCombo(svc); }
  });

  const setLine=(key,patch)=>setLines(prev=>prev.map(l=>l.key===key?{...l,...patch}:l));
  const chosen=lines.filter(l=>l.checked&&(+l.unit_price>0||+l.qty>0));
  const total=chosen.reduce((s,l)=>s+(+l.qty||1)*(+l.unit_price||0),0);

  const handleAdd=async()=>{
    if(chosen.length===0){alert("Select at least one line");return;}
    setSaving(true);
    try{
      await onAdd(chosen.map(l=>({
        type:l.type, description:l.description, part_sku:l.part_sku||"",
        ws_stock_id:l.type==="part"?l.ws_stock_id:null,
        qty:+l.qty||1, unit_price:+l.unit_price||0,
        cost_price:l.type==="part"?+l.cost_price||0:0,
        markup_pct:l.type==="part"?+l.markup_pct||0:0,
        total:+((+l.qty||1)*(+l.unit_price||0)).toFixed(2),
      })));
    }catch(e){ alert("Add failed: "+e.message); setSaving(false); }
  };

  const sq=search.trim().toLowerCase();
  const filteredCombos=sq?combos.filter(s=>{
    const h=`${s.name||""} ${parseComboItems(s).map(c=>c.name).join(" ")}`.toLowerCase();
    return sq.split(/\s+/).every(w=>h.includes(w));
  }):combos;

  return (
    <Overlay onClose={onClose} wide>
      <MHead title="⚡ Add Combo" onClose={onClose}/>
      {combos.length===0?(
        <div style={{textAlign:"center",padding:"32px 16px",color:"var(--text3)"}}>
          <div style={{fontSize:32,marginBottom:8}}>⚡</div>
          <div style={{fontWeight:700,color:"var(--text)",marginBottom:6}}>No combos yet</div>
          <div style={{fontSize:13,lineHeight:1.6,marginBottom:16}}>
            A combo is a service with parts bundled in —<br/>
            e.g. <strong>Oil Service</strong> = labour + oil + oil filter + air filter.<br/>
            One click adds the whole package to the quote.
          </div>
          {onSaveService&&(
            <button className="btn btn-primary" onClick={()=>setEditor({item:null})}>⚡ Create Combo</button>
          )}
        </div>
      ):!selected?(
        <div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:10}}>
            <input className="inp" autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Search combos..." style={{flex:1}}/>
            {onSaveService&&(
              <button className="btn btn-ghost btn-sm" style={{flexShrink:0,border:"1px solid rgba(251,191,36,.5)",color:"#f59e0b",fontWeight:700}} onClick={()=>setEditor({item:null})}>+ New Combo</button>
            )}
          </div>
          <div style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden",maxHeight:380,overflowY:"auto"}}>
            {filteredCombos.length===0&&<div style={{padding:"16px",color:"var(--text3)",fontSize:13}}>No combos match "{search}"</div>}
            {filteredCombos.map(s=>{
              const ci=parseComboItems(s);
              const rate=+(s.default_price||s.price||s.rate||0);
              return (
                <div key={s.id} onClick={()=>pickCombo(s)} style={{padding:"10px 14px",cursor:"pointer",borderBottom:"1px solid var(--border)",display:"flex",flexDirection:"column",gap:4}}>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <span style={{fontSize:16,flexShrink:0}}>⚡</span>
                    <div style={{flex:1,minWidth:0,fontWeight:700,fontSize:14,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.name}</div>
                    {rate>0&&<div style={{fontWeight:700,fontFamily:"Rajdhani,sans-serif",color:"var(--accent)",fontSize:13,flexShrink:0}}>{fmtAmt(rate)}</div>}
                  </div>
                  <div style={{display:"flex",gap:6,alignItems:"center",paddingLeft:24}}>
                    <span style={{fontSize:11,color:"var(--text3)",fontWeight:600,flexShrink:0}}>{ci.length} part{ci.length>1?"s":""}{rate>0?" + labour":""}</span>
                    <span style={{fontSize:12,color:"var(--text3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1,minWidth:0}}>
                      {ci.map(c=>`${c.name}${+c.qty>1?` ×${c.qty}`:""}`).join(" + ")}
                    </span>
                  </div>
                  {(onSaveService||onDeleteService)&&(
                    <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
                      {onSaveService&&(
                        <button className="btn btn-ghost btn-xs" title="Edit combo" style={{fontSize:14}}
                          onClick={e=>{e.stopPropagation();setEditor({item:s});}}>✏️</button>
                      )}
                      {onSaveService&&(
                        <button className="btn btn-ghost btn-xs" title="Duplicate combo — copy it, then add extra items" style={{fontSize:14}}
                          onClick={e=>{e.stopPropagation();setEditor({item:{...s,id:undefined,name:`${s.name} (Copy)`}});}}>📋</button>
                      )}
                      {onDeleteService&&(
                        <button className="btn btn-ghost btn-xs" title="Delete combo" style={{fontSize:14,color:"var(--red)"}}
                          onClick={async e=>{
                            e.stopPropagation();
                            if(!window.confirm(`Delete combo "${s.name}"?\n\nThis removes the service preset completely (it will also disappear from the Services tab).`)) return;
                            try{ await onDeleteService(s.id); }catch(err){ alert("Delete failed: "+err.message); }
                          }}>🗑</button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ):(
        <div>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
            <button className="btn btn-ghost btn-xs" onClick={()=>{setSelected(null);setLines([]);}}>← Back</button>
            <span style={{fontWeight:800,fontSize:15}}>⚡ {selected.name}</span>
          </div>
          <div style={{border:"1px solid var(--border)",borderRadius:10,overflow:"hidden",marginBottom:12}}>
            {lines.map(l=>(
              <div key={l.key} style={{padding:"9px 12px",borderBottom:"1px solid var(--border)",background:l.checked?"var(--surface2)":"var(--surface)",opacity:l.checked?1:.5}}>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <input type="checkbox" checked={l.checked} onChange={e=>setLine(l.key,{checked:e.target.checked})} style={{width:17,height:17,cursor:"pointer",flexShrink:0,accentColor:l.type==="part"?"var(--blue)":"var(--green)"}}/>
                  <span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:99,flexShrink:0,background:l.type==="part"?"rgba(96,165,250,.15)":"rgba(52,211,153,.15)",color:l.type==="part"?"var(--blue)":"var(--green)"}}>
                    {l.type==="part"?"🔩":"👷"}
                  </span>
                  <div style={{flex:1,minWidth:0,fontWeight:600,fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{l.description}</div>
                  <span style={{fontWeight:800,fontSize:13,fontFamily:"Rajdhani,sans-serif",color:"var(--accent)",flexShrink:0}}>{fmtAmt((+l.qty||1)*(+l.unit_price||0))}</span>
                </div>
                <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginTop:6,paddingLeft:25}}>
                  <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",flex:1,minWidth:0}}>
                    {l.part_sku&&<code style={{fontSize:10,color:"var(--text3)"}}>{l.part_sku}</code>}
                    {l.stockQty!==null&&<span style={{fontSize:10,fontWeight:700,color:l.stockQty<=0?"var(--red)":"var(--green)"}}>{l.stockQty<=0?"⛔ Out of stock":`${l.stockQty} in stock`}</span>}
                    {l.type==="part"&&+l.cost_price>0&&<span style={{fontSize:10,color:"#f59e0b",fontWeight:600}}>cost {fmtAmt(l.cost_price)} +{l.markup_pct}%</span>}
                  </div>
                  <div style={{display:"flex",gap:6,alignItems:"center",flexShrink:0,marginLeft:"auto"}}>
                    <input type="number" min="1" step="1" value={l.qty} onChange={e=>setLine(l.key,{qty:e.target.value})}
                      style={{width:48,textAlign:"center",fontSize:13,fontWeight:700,padding:"3px 4px",borderRadius:6,border:"1px solid var(--border)",background:"var(--surface)",color:"var(--text)",flexShrink:0}}/>
                    <span style={{fontSize:11,color:"var(--text3)",flexShrink:0}}>×</span>
                    <input type="number" min="0" step="0.01" value={l.unit_price} onChange={e=>setLine(l.key,{unit_price:e.target.value})}
                      style={{width:80,textAlign:"right",fontSize:13,fontWeight:700,fontFamily:"Rajdhani,sans-serif",padding:"3px 6px",borderRadius:6,border:"1px solid var(--border)",background:"var(--surface)",color:"var(--text)",flexShrink:0}}/>
                  </div>
                </div>
              </div>
            ))}
            <div style={{display:"flex",justifyContent:"flex-end",gap:10,padding:"9px 12px",background:"rgba(251,191,36,.07)",fontWeight:800}}>
              <span style={{fontSize:12,color:"var(--text3)",fontWeight:700,alignSelf:"center"}}>Combo total</span>
              <span style={{fontFamily:"Rajdhani,sans-serif",fontSize:16,color:"#f59e0b"}}>{fmtAmt(total)}</span>
            </div>
          </div>
          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" style={{flex:2}} onClick={handleAdd} disabled={saving||chosen.length===0}>
              {saving?"Adding...":`⚡ Add ${chosen.length} item${chosen.length!==1?"s":""} to Quote`}
            </button>
          </div>
        </div>
      )}

      {/* Inline combo creator/editor — same editor as the Services tab */}
      {editor&&onSaveService&&(
        <WsServiceModal
          item={editor.item}
          wsStock={stockList}
          wsId={wsId}
          onSave={async(d)=>{
            if(!editor.item&&!parseComboItems(d).length){alert("Add at least one combo item (part) so this service works as a combo");return;}
            await onSaveService(d);
            if(parseComboItems(d).length) setPendingPick(d.name);
            setEditor(null);
            setSelected(null); setLines([]);
          }}
          onClose={()=>setEditor(null)}/>
      )}
    </Overlay>
  );
}

function WorkshopItemModal({type, wsStock=[], wsServices=[], existingItems=[], defaultMarkupPct=0, onSave, onClose, onGoToStock, onRefresh, wsId=null, parts=[], partFitments=[], vehicles=[], vehicleMake="", vehicleModel="", vehicleLabel="", savedCyl=0, engineCyl=0, onRememberCyl, savedOil=0, engineOil=0, vehicleVin="", vehicleYear="", vehicleEngine="", onRememberOil,linkedBranchId=null, linkedBranchName="", mainBranchId=null, t}) {
  const [desc,        setDesc]        = useState("");
  const [qty,         setQty]         = useState(1);
  const [price,       setPrice]       = useState("");
  const [costPrice,   setCostPrice]   = useState(0);
  const [markupPct,   setMarkupPct]   = useState(defaultMarkupPct);
  const [selItem,     setSelItem]     = useState(null);
  const [selSource,   setSelSource]   = useState(null); // "stock" | "main"
  const [skipMainSearch, setSkipMainSearch] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [jbCopied,    setJbCopied]    = useState(false);
  const [search,      setSearch]      = useState("");
  const [saving,      setSaving]      = useState(false);
  const [justAdded,   setJustAdded]   = useState(false);
  const [addedIds,    setAddedIds]    = useState(new Set());
  const [localExtras, setLocalExtras] = useState([]); // items created this session
  // Create-new / edit sub-form
  const [creating,    setCreating]    = useState(false);
  const [editingItem, setEditingItem] = useState(null); // stock/service record being edited
  const [localEdits,  setLocalEdits]  = useState({});   // id -> patched fields (until parent refreshes)
  const [newName,     setNewName]     = useState("");
  const [newSku,      setNewSku]      = useState("");
  const [newCost,     setNewCost]     = useState("");
  const [newSell,     setNewSell]     = useState("");
  const [newPerCyl,   setNewPerCyl]   = useState(false); // qty should match the vehicle's cylinder count (spark plugs, injectors, coils…)
  const [createSaving,setCreateSaving]= useState(false);
  const [showSkuDrop, setShowSkuDrop] = useState(false);
  const descRef = useRef(null);
  const skuTrim=newSku.trim();
  const skuSuggs=skuTrim.length>0
    ? wsStock.filter(s=>s.sku&&s.sku.toLowerCase().includes(skuTrim.toLowerCase())).slice(0,8)
    : [];
  const skuDup=skuTrim?wsStock.find(s=>s.id!==editingItem?.id&&s.sku&&s.sku.toLowerCase()===skuTrim.toLowerCase()):null;

  const baseList = type==="part" ? wsStock : wsServices;
  const list = [...localExtras, ...baseList].map(p=>localEdits[p.id]?{...p,...localEdits[p.id]}:p);
  const existingSkus = new Set(existingItems.map(i=>i.part_sku).filter(Boolean));

  const filtered = list.filter(p=>{
    if(addedIds.has(p.id)) return false;
    if(p.sku && existingSkus.has(p.sku)) return false;
    if(!search.trim()) return true;
    const hay=`${p.name||""} ${p.sku||""} ${p.description||""}`.toLowerCase();
    return search.trim().toLowerCase().split(/\s+/).every(w=>hay.includes(w));
  }).slice(0,30);

  // Main inventory (head office parts DB), filtered to this job's vehicle via
  // part_fitments. Kept fitment-only (no code/text fallback) to avoid pulling
  // in parts that don't actually fit — same precision trade-off used for the
  // Spare Shop "parts for this vehicle" count.
  // Matching is case-insensitive and falls back to a loose substring match on
  // model text (e.g. job vehicle_model "Vitz" vs vehicle record model
  // "VITZ AFRICA (2023-2026)") — the job's free-text make/model rarely matches
  // the vehicles-table code/model exactly by case or by full string.
  const hasVehicle = type==="part" && !!vehicleMake;
  const matchVIds = useMemo(()=>{
    if(!hasVehicle) return new Set();
    const jMake=vehicleMake.toLowerCase();
    const jModel=(vehicleModel||"").toLowerCase();
    const byMake=vehicles.filter(v=>(v.make||"").toLowerCase()===jMake);
    let matchV=byMake;
    if(jModel){
      matchV=byMake.filter(v=>(v.code||"").toLowerCase()===jModel);
      if(matchV.length===0) matchV=byMake.filter(v=>(v.model||"").toLowerCase()===jModel);
      if(matchV.length===0) matchV=byMake.filter(v=>{
        const vm=(v.model||"").toLowerCase();
        return vm && (vm.includes(jModel)||jModel.includes(vm));
      });
    }
    return new Set(matchV.map(v=>String(v.id)));
  },[hasVehicle,vehicleMake,vehicleModel,vehicles]);

  // Cylinder count for per-cylinder parts (spark plugs, injectors, coils…):
  // read from the job's model text plus matched catalog vehicles' engine/variant.
  // Only used when every source that names a count agrees; otherwise 0 and the
  // manual picker is shown as before.
  const oilL = savedOil || engineOil || 0; // litres for engine-oil parts
  const detectedCyl = useMemo(()=>{
    const counts = new Set();
    const own = guessCylinders(vehicleModel);
    if(own) counts.add(own);
    vehicles.filter(v=>matchVIds.has(String(v.id))).forEach(v=>{
      const c = guessCylinders(v.engine, v.variant);
      if(c) counts.add(c);
    });
    return savedCyl || engineCyl || (counts.size===1 ? [...counts][0] : 0);
  },[savedCyl,engineCyl,vehicleModel,vehicles,matchVIds]);

  // The global partFitments prop is loaded once at app start and cached —
  // fitments added/linked since then (e.g. from the vehicle-fitment search
  // page) won't be in it yet. Re-fetch fresh, scoped to just the matched
  // vehicle(s), so newly-linked parts show up without a full app reload —
  // same fix already applied to the Spare Shop "parts for this vehicle" search.
  const [freshFitments,setFreshFitments]=useState([]);
  useEffect(()=>{
    if(matchVIds.size===0){ setFreshFitments([]); return; }
    let cancelled=false;
    api.fresh("part_fitments",`vehicle_id=in.(${[...matchVIds].join(",")})&select=part_id,vehicle_id`)
      .then(d=>{ if(!cancelled) setFreshFitments(Array.isArray(d)?d:[]); })
      .catch(()=>{});
    return ()=>{cancelled=true;};
  },[matchVIds]);

  const vehicleMatchedPartIds = useMemo(()=>{
    if(matchVIds.size===0) return new Set();
    const combined=[...partFitments,...freshFitments];
    return new Set(combined.filter(f=>matchVIds.has(String(f.vehicle_id))).map(f=>String(f.part_id)));
  },[matchVIds,partFitments,freshFitments]);

  // Overlay the workshop's linked-branch stock/price onto the matched parts —
  // the raw `parts` row is unscoped (could belong to any branch), so without this
  // the modal can show the wrong stock/price for a franchise workshop's actual
  // linked shop. Same branch_stock-preferred-over-main pattern as Spare Shop.
  const [branchStockMap,setBranchStockMap]=useState({});
  useEffect(()=>{
    if(!linkedBranchId||vehicleMatchedPartIds.size===0){ setBranchStockMap({}); return; }
    let cancelled=false;
    const bsIds=[linkedBranchId,...(mainBranchId&&mainBranchId!==linkedBranchId?[mainBranchId]:[])];
    api.get("branch_stock",`branch_id=in.(${bsIds.join(",")})&part_id=in.(${[...vehicleMatchedPartIds].join(",")})&select=part_id,stock,price,branch_id`)
      .then(d=>{
        if(cancelled||!Array.isArray(d)) return;
        const map={};
        d.forEach(bs=>{
          const k=String(bs.part_id);
          if(!map[k]||String(bs.branch_id)===String(linkedBranchId)) map[k]=bs;
        });
        setBranchStockMap(map);
      }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[linkedBranchId,mainBranchId,vehicleMatchedPartIds]);

  const mainPartsPool = useMemo(()=>{
    if(vehicleMatchedPartIds.size===0) return [];
    return parts.filter(p=>vehicleMatchedPartIds.has(String(p.id))).map(p=>{
      const bs=branchStockMap[String(p.id)];
      return bs?{...p,stock:bs.stock??0,price:bs.price??p.price}:p;
    });
  },[parts,vehicleMatchedPartIds,branchStockMap]);

  const showMainPanel = hasVehicle && !skipMainSearch;

  const mainFiltered = !showMainPanel ? [] : (()=>{
    const pool = mainPartsPool.filter(p=>!(p.sku&&existingSkus.has(p.sku)));
    const sq=search.trim().toLowerCase();
    const list = sq
      ? pool.filter(p=>{
          const hay=`${p.name||""} ${p.sku||""} ${p.oe_number||""} ${p.brand||""}`.toLowerCase();
          return sq.split(/\s+/).every(w=>hay.includes(w));
        })
      : pool;
    return list.slice(0,30);
  })();

  const mainStockBadge=(p)=>{
    const q=+p.stock||0;
    const low=+p.min_stock||0;
    const color=q<=0?"var(--red)":q<=low?"var(--yellow)":"var(--green)";
    return <span style={{fontSize:11,fontWeight:700,color,fontFamily:"Rajdhani,sans-serif",flexShrink:0}}>{q<=0?"⛔ Out":q<=low?`⚠️ ${q}`:q}</span>;
  };

  const total = (+qty||0)*(+price||0);

  const resetForm=()=>{ setDesc(""); setQty(1); setPrice(""); setCostPrice(0); setMarkupPct(defaultMarkupPct); setSelItem(null); setSelSource(null); setSearch(""); };

  const selectMainPart=(p)=>{
    setSelItem(p);
    setSelSource("main");
    setDesc(p.name);
    const cost=+(p.cost_price||0);
    const listPrice=+(p.price||0);
    if(cost>0&&defaultMarkupPct>0){
      setCostPrice(cost);
      setMarkupPct(defaultMarkupPct);
      setPrice(String(+(cost*(1+defaultMarkupPct/100)).toFixed(2)));
    } else if(cost>0){
      setCostPrice(cost);
      const mp=listPrice>0?+((listPrice/cost-1)*100).toFixed(1):0;
      setMarkupPct(mp);
      setPrice(String(listPrice||cost));
    } else {
      setCostPrice(0);
      setMarkupPct(defaultMarkupPct);
      setPrice(String(listPrice||""));
    }
    // Per-cylinder parts (spark plugs, injectors, coils…) vary by vehicle — leave qty
    // blank so the cylinder-count picker below forces a real choice, instead of
    // silently carrying over whatever qty was last used or defaulting to 1.
    setQty(p.qty_per_cylinder?(detectedCyl||""):(type==="part"&&isOilPart(p.name)?(oilL||""):(+p.default_qty>0?+p.default_qty:1)));
    setSearch("");
    setCreating(false);
  };

  const selectItem=(p)=>{
    setSelItem(p);
    setSelSource("stock");
    setDesc(p.name);
    const cost=+(p.unit_cost||0);
    const listPrice=+(p.unit_price||p.default_price||p.price||p.rate||0);
    if(type==="part"&&cost>0&&defaultMarkupPct>0){
      setCostPrice(cost);
      setMarkupPct(defaultMarkupPct);
      setPrice(String(+(cost*(1+defaultMarkupPct/100)).toFixed(2)));
    } else if(type==="part"&&cost>0){
      setCostPrice(cost);
      const mp=listPrice>0?+((listPrice/cost-1)*100).toFixed(1):0;
      setMarkupPct(mp);
      setPrice(String(listPrice||cost));
    } else {
      setCostPrice(0);
      setMarkupPct(defaultMarkupPct);
      setPrice(String(listPrice||""));
    }
    setQty(p.qty_per_cylinder?(detectedCyl||""):(type==="part"&&isOilPart(p.name)?(oilL||""):(+p.default_qty>0?+p.default_qty:1)));
    setSearch("");
    setCreating(false);
  };

  const openCreateForm=()=>{
    setEditingItem(null);
    setNewName(search.trim());
    setNewSku("");
    setNewCost("");
    setNewSell("");
    setNewPerCyl(false);
    setCreating(true);
  };

  const openEditForm=(p)=>{
    setEditingItem(p);
    setNewName(p.name||"");
    setNewSku(p.sku||"");
    setNewCost(String(p.unit_cost||""));
    setNewSell(String(type==="part"?(p.unit_price||""):(p.default_price||p.rate||p.price||"")));
    setNewPerCyl(!!p.qty_per_cylinder);
    setCreating(true);
  };

  const handleEditUpdate=async()=>{
    if(!newName.trim()){alert("Enter a name");return;}
    setCreateSaving(true);
    try{
      const patch=type==="part"
        ?{name:newName.trim(),sku:newSku.trim()||null,unit_cost:+newCost||0,unit_price:+newSell||0,qty_per_cylinder:newPerCyl}
        :{name:newName.trim(),default_price:+newSell||0,rate:+newSell||0};
      const res=await api.patch(type==="part"?"workshop_stock":"workshop_services","id",editingItem.id,patch);
      if(!Array.isArray(res)&&res?.code){ alert(`Update failed: ${res.message||res.code}`); return; }
      setLocalEdits(prev=>({...prev,[editingItem.id]:patch}));
      setLocalExtras(prev=>prev.map(x=>x.id===editingItem.id?{...x,...patch}:x));
      if(selItem?.id===editingItem.id) selectItem({...editingItem,...patch});
      // Local edits above only cover this modal instance — without this, closing and
      // reopening "Add Part" re-reads the parent's still-stale wsStock/wsServices prop
      // and the edit silently appears to have "not saved" even though the DB is correct.
      onRefresh?.();
      setCreating(false);
      setEditingItem(null);
    }catch(e){ alert("Update failed: "+e.message); }
    finally{ setCreateSaving(false); }
  };

  const useSearchAsDesc=()=>{
    setDesc(search.trim());
    setSearch("");
    setCreating(false);
    setTimeout(()=>descRef.current?.focus(),50);
  };

  const handleCreateAndSelect=async()=>{
    if(!newName.trim()){alert("Enter a name");return;}
    setCreateSaving(true);
    try{
      const id=`${type==="part"?"WSK":"WSS"}-${Date.now()}`;
      let newItem;
      if(type==="part"){
        const payload={id,workshop_id:wsId||null,name:newName.trim(),sku:newSku.trim()||null,unit_cost:+newCost||0,unit_price:+newSell||0,qty:0,min_qty:0,qty_per_cylinder:newPerCyl};
        await api.insert("workshop_stock",payload);
        newItem={...payload};
      } else {
        const payload={id,workshop_id:wsId||null,name:newName.trim(),description:"",default_price:+newSell||0,rate:+newSell||0};
        await api.insert("workshop_services",payload);
        newItem={...payload};
      }
      setLocalExtras(prev=>[newItem,...prev]);
      setSearch(newName.trim());
      setCreating(false);
      // auto-select after a tick so filtered list updates
      setTimeout(()=>selectItem(newItem),30);
      onRefresh?.();
    }catch(e){ alert("Create failed: "+e.message); }
    finally{ setCreateSaving(false); }
  };

  const handleSave=async()=>{
    if(!desc.trim()||!price){alert("Fill description and price");return;}
    if(selItem?.qty_per_cylinder&&!(+qty>0)){alert("Please select how many cylinders this vehicle has");return;}
    if(type==="part"&&isOilPart(selItem?.name)&&!(+qty>0)){alert("Please enter how many litres of oil this vehicle takes");return;}
    setSaving(true);
    try{
      let stockId=type==="part"&&selItem&&selSource==="stock"?selItem.id:null;
      // Typed directly into the form with nothing picked from Workshop Stock or Main
      // Inventory — this is a brand-new part/labour entry. Persist it to the
      // workshop's own WS Stock / Services list too (qty:0 — a catalog/price entry,
      // not a stock count) so it's searchable and reusable on future jobs instead of
      // only ever existing as this one job's line item.
      if(!selItem){
        const newId=`${type==="part"?"WSK":"WSS"}-${Date.now()}`;
        if(type==="part"){
          const payload={id:newId,workshop_id:wsId||null,name:desc.trim(),sku:"",unit_cost:+costPrice||0,unit_price:+price||0,qty:0,min_qty:0};
          await api.insert("workshop_stock",payload);
          setLocalExtras(prev=>[payload,...prev]);
          stockId=newId;
        } else {
          const payload={id:newId,workshop_id:wsId||null,name:desc.trim(),description:"",default_price:+price||0,rate:+price||0};
          await api.insert("workshop_services",payload);
          setLocalExtras(prev=>[payload,...prev]);
        }
      }
      await onSave({
        type,
        description:desc,
        part_sku:selItem?selItem.sku||selItem.oe_number||"":"",
        ws_stock_id:stockId,
        qty:+qty,
        unit_price:+price,
        cost_price:type==="part"?+costPrice:0,
        markup_pct:type==="part"?+markupPct:0,
        total:(+qty)*(+price),
      });
      // Some parts always go on in twos/pairs etc. — quietly remember whatever qty was
      // actually used so the next quote for this same part starts prefilled with it,
      // instead of everyone having to retype it every single time. Skip per-cylinder
      // parts — their qty legitimately varies by vehicle, so there's no single
      // "default" worth learning (that's what the cylinder picker above is for).
      if(type==="part"&&selItem&&!selItem.qty_per_cylinder&&+qty!==(+selItem.default_qty||1)){
        if(selSource==="stock") api.patch("workshop_stock","id",selItem.id,{default_qty:+qty}).catch(()=>{});
        else if(selSource==="main") api.patch("parts","id",selItem.id,{default_qty:+qty}).catch(()=>{});
      }
      if(selItem?.id) setAddedIds(prev=>new Set([...prev,selItem.id]));
      resetForm();
      setJustAdded(true);
      setTimeout(()=>setJustAdded(false),2000);
    }catch(e){ alert("Save failed: "+e.message); }
    finally{ setSaving(false); }
  };

  // Only ~11 makes get a real justbrakes.co.za landing page (see justBrakesUrl) —
  // for everything else the link dumps the user on the generic catalogue with an
  // empty "search makes" box, so copy the make to the clipboard to paste in there.
  const openJustBrakes=()=>{
    if(vehicleMake&&!justBrakesHasMakePage(vehicleMake)){
      navigator.clipboard?.writeText(vehicleMake).then(()=>{
        setJbCopied(true);
        setTimeout(()=>setJbCopied(false),4000);
      }).catch(()=>{});
    }
  };

  const stockBadge=(p)=>{
    if(type!=="part") return null;
    const q=+p.qty||0;
    const low=+p.min_qty||0;
    const color=q<=0?"var(--red)":q<=low?"var(--yellow)":"var(--green)";
    return <span style={{fontSize:11,fontWeight:700,color,fontFamily:"Rajdhani,sans-serif",flexShrink:0}}>
      {q<=0?"⛔ Out":q<=low?`⚠️ ${q}`:q} {type==="part"&&p.unit?p.unit:""}
    </span>;
  };

  return (
    <Overlay onClose={onClose} wide>
      <MHead title={type==="part"?"🔩 Add Part":"👷 Add Labour"} onClose={onClose}/>

      <div style={{marginBottom:14}}>
        <FL label={type==="part"?"Search Workshop Stock":"Search Service Preset"}/>
        <div style={{marginBottom:8}}>
          <input className="inp" value={search} onChange={e=>{setSearch(e.target.value);setSelItem(null);setSelSource(null);setCreating(false);}}
            placeholder={type==="part"?"Search part name, SKU...":"Search service name..."}
            onKeyDown={e=>{ if(e.key==="Enter"&&search.trim()&&filtered.length===0) useSearchAsDesc(); }}/>
        </div>

        {type==="part"&&hasVehicle&&(
          <div style={{marginBottom:8,display:"flex",gap:14,flexWrap:"wrap"}}>
            <a href={justBrakesUrl(vehicleMake)} target="_blank" rel="noopener noreferrer" onClick={openJustBrakes}
              style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:12,color:"var(--blue)",textDecoration:"none"}}
              title={`Check pricing/fitment on Just Brakes for ${vehicleMake}`}>
              🛞 Check Just Brakes catalogue for {vehicleMake} →
            </a>
            <a href={SAFELINE_BRAKES_URL} target="_blank" rel="noopener noreferrer"
              style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:12,color:"var(--blue)",textDecoration:"none"}}
              title="Open Safeline's Brake Finder (Manufacturer/Series/Part Number search)">
              🛡️ Safeline Brake Finder →
            </a>
            {jbCopied&&<div style={{width:"100%",fontSize:11,color:"var(--green)"}}>✅ "{vehicleMake}" copied — paste it into Just Brakes' "Search makes…" box</div>}
          </div>
        )}

        {hasVehicle&&(
          <label style={{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"var(--text3)",marginBottom:8,cursor:"pointer"}}>
            <input type="checkbox" checked={skipMainSearch} onChange={e=>setSkipMainSearch(e.target.checked)} style={{width:14,height:14,cursor:"pointer"}}/>
            Don't search main parts database for this vehicle
          </label>
        )}

        {!selItem&&(
        <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
        <div style={{flex:"1 1 260px",minWidth:0}}>
          {showMainPanel&&<div style={{fontSize:11,fontWeight:700,color:"var(--text3)",marginBottom:4,textTransform:"uppercase",letterSpacing:".04em"}}>🔧 Workshop Stock</div>}
        {(search||list.length<=10)&&(
          <div style={{border:"1px solid var(--border)",borderRadius:10,maxHeight:creating?180:300,overflowY:"auto",marginBottom:8}}>
            {(search?filtered:list.slice(0,20)).length===0
              ? <div style={{padding:"14px 16px"}}>
                  <div style={{color:"var(--text3)",fontSize:13,marginBottom:10}}>
                    {search
                      ? `"${search}" not found in ${type==="part"?"workshop stock":"services"}`
                      : (type==="part"?"No workshop stock yet":"No services yet")}
                  </div>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    {search&&wsId&&(
                      <button className="btn btn-primary btn-sm" onClick={openCreateForm}>
                        ➕ Create New {type==="part"?"Part":"Service"}
                      </button>
                    )}
                    {search&&(
                      <button className="btn btn-ghost btn-sm" onClick={useSearchAsDesc}>
                        Add manually ↓
                      </button>
                    )}
                    {!search&&type==="part"&&onGoToStock&&(
                      <button className="btn btn-primary btn-sm" onClick={()=>{onClose();onGoToStock();}}>
                        + Add to WS Stock
                      </button>
                    )}
                    {search&&type==="part"&&(
                      <a href={justBrakesUrl(vehicleMake)} target="_blank" rel="noopener noreferrer" onClick={openJustBrakes}
                        className="btn btn-ghost btn-sm" style={{color:"var(--blue)",borderColor:"rgba(96,165,250,.3)",textDecoration:"none"}}>
                        🛞 Search Just Brakes{vehicleMake?` (${vehicleMake})`:""}
                      </a>
                    )}
                    {search&&type==="part"&&(
                      <a href={SAFELINE_BRAKES_URL} target="_blank" rel="noopener noreferrer"
                        className="btn btn-ghost btn-sm" style={{color:"var(--blue)",borderColor:"rgba(96,165,250,.3)",textDecoration:"none"}}>
                        🛡️ Safeline Brake Finder
                      </a>
                    )}
                  </div>
                  {jbCopied&&<div style={{fontSize:11,color:"var(--green)",marginTop:6}}>✅ "{vehicleMake}" copied — paste it into Just Brakes' "Search makes…" box</div>}
                </div>
              : (search?filtered:list.slice(0,20)).map(p=>(
                  <div key={p.id} onClick={()=>selectItem(p)}
                    style={{padding:"10px 12px",cursor:"pointer",borderBottom:"1px solid var(--border)",display:"flex",gap:10,alignItems:"center"}}
                    onMouseEnter={e=>e.currentTarget.style.background="var(--surface2)"}
                    onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                    <div style={{fontSize:22,flexShrink:0}}>{type==="part"?"🔩":"🔧"}</div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:600,fontSize:13}}>
                        {p.name}
                        {p.quote_only&&<span style={{marginLeft:6,fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",borderRadius:4,padding:"1px 5px"}}>📋 Quote only</span>}
                      </div>
                      {p.sku&&<code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--blue)"}}>{p.sku}</code>}
                      {p.description&&<div style={{fontSize:12,color:"var(--text3)",marginTop:1}}>{p.description}</div>}
                    </div>
                    <div style={{textAlign:"right",flexShrink:0}}>
                      <div style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:13}}>{fmtAmt(p.unit_price||p.default_price||p.price||p.rate||0)}</div>
                      {type==="part"&&!p.quote_only&&stockBadge(p)}
                    </div>
                    <button className="btn btn-ghost btn-xs" title={`Edit ${type==="part"?"stock item":"service"}`} style={{flexShrink:0,fontSize:14}}
                      onClick={e=>{e.stopPropagation();openEditForm(p);}}>✏️</button>
                  </div>
                ))
            }
          </div>
        )}
        </div>

        {showMainPanel&&(
          <div style={{flex:"1 1 260px",minWidth:0}}>
            <div style={{fontSize:11,fontWeight:700,color:"var(--blue)",marginBottom:4,textTransform:"uppercase",letterSpacing:".04em"}}>
              🏭 Main Inventory{vehicleLabel?` — fits ${vehicleLabel}`:""}
            </div>
            {linkedBranchId&&(
              <div style={{fontSize:11,color:"var(--text3)",marginBottom:6}}>
                🏪 Stock/price shown from linked shop: <span style={{color:"var(--text2)",fontWeight:600}}>{linkedBranchName||linkedBranchId}</span>
              </div>
            )}
            <div style={{border:"1px solid var(--border)",borderRadius:10,maxHeight:300,overflowY:"auto",marginBottom:8}}>
              {mainFiltered.length===0
                ? <div style={{padding:"14px 16px",color:"var(--text3)",fontSize:13}}>
                    {mainPartsPool.length===0
                      ? "No main-inventory fitments recorded for this vehicle yet"
                      : `"${search}" not found in main inventory`}
                  </div>
                : mainFiltered.map(p=>{
                    const thumb=toImgUrl(p.image_url);
                    return (
                    <div key={p.id} onClick={()=>selectMainPart(p)}
                      style={{padding:"10px 12px",cursor:"pointer",borderBottom:"1px solid var(--border)",display:"flex",gap:10,alignItems:"center"}}
                      onMouseEnter={e=>e.currentTarget.style.background="var(--surface2)"}
                      onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                      {thumb
                        ? <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer"
                            onClick={e=>{e.stopPropagation();setLightboxUrl(p.image_url);}}
                            onError={e=>{e.target.style.display="none";e.target.nextSibling.style.display="flex";}}
                            style={{width:36,height:36,objectFit:"contain",borderRadius:6,background:"#f5f5f5",border:"1px solid var(--border)",cursor:"zoom-in",flexShrink:0}}/>
                        : null}
                      <div style={{fontSize:22,flexShrink:0,display:thumb?"none":"flex"}}>🏭</div>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontWeight:600,fontSize:13}}>{p.name}</div>
                        {(p.sku||p.oe_number)&&<code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--blue)"}}>{p.sku||p.oe_number}</code>}
                      </div>
                      <div style={{textAlign:"right",flexShrink:0}}>
                        <div style={{fontWeight:700,color:"var(--accent)",fontFamily:"Rajdhani,sans-serif",fontSize:13}}>{fmtAmt(p.price||0)}</div>
                        {mainStockBadge(p)}
                      </div>
                    </div>
                  );})
              }
            </div>
          </div>
        )}
        </div>
        )}

        {/* Create-new mini form */}
        {creating&&(
          <div style={{border:"1px solid var(--accent)",borderRadius:10,padding:"14px 16px",marginBottom:12,background:"rgba(255,122,46,.04)"}}>
            <div style={{fontWeight:700,fontSize:13,marginBottom:12,color:"var(--accent)"}}>
              {editingItem?`✏️ Edit ${type==="part"?"Stock Item":"Service"}`:`➕ New ${type==="part"?"Stock Item":"Service"}`}
            </div>
            <FD style={{marginBottom:10}}>
              <FL label="Name *"/>
              <input className="inp" value={newName} onChange={e=>setNewName(e.target.value)} placeholder={type==="part"?"e.g. Oil Filter":"e.g. Oil Change"} autoFocus/>
            </FD>
            {type==="part"&&(
              <FD style={{marginBottom:10}}>
                <FL label="Part Number / SKU"/>
                <div style={{position:"relative"}}>
                  <input className="inp" value={newSku}
                    onChange={e=>{setNewSku(e.target.value);setShowSkuDrop(true);}}
                    onFocus={()=>setShowSkuDrop(true)}
                    onBlur={()=>setTimeout(()=>setShowSkuDrop(false),150)}
                    placeholder="e.g. OIL-15W40"
                    style={skuDup?{borderColor:"var(--red)",outline:"none"}:{}}/>
                  {skuDup&&(
                    <div style={{fontSize:11,color:"var(--red)",marginTop:3,fontWeight:600}}>
                      ⚠️ SKU already in use: <b>{skuDup.name}</b>
                    </div>
                  )}
                  {showSkuDrop&&skuSuggs.length>0&&(
                    <div style={{position:"absolute",top:"calc(100% + 2px)",left:0,right:0,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:8,zIndex:200,maxHeight:180,overflowY:"auto",boxShadow:"0 6px 20px rgba(0,0,0,.18)"}}>
                      <div style={{padding:"5px 10px",fontSize:10,color:"var(--text3)",borderBottom:"1px solid var(--border)",letterSpacing:".05em",textTransform:"uppercase"}}>Existing SKUs — click to copy</div>
                      {skuSuggs.map(s=>(
                        <div key={s.id}
                          onMouseDown={()=>{setNewSku(s.sku);setShowSkuDrop(false);}}
                          style={{padding:"8px 12px",cursor:"pointer",borderBottom:"1px solid var(--border)",display:"flex",gap:10,alignItems:"center"}}
                          onMouseEnter={e=>e.currentTarget.style.background="var(--surface2)"}
                          onMouseLeave={e=>e.currentTarget.style.background=""}>
                          <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",flexShrink:0}}>{s.sku}</code>
                          <span style={{fontSize:12,color:"var(--text2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </FD>
            )}
            <FG style={{marginBottom:12}}>
              <div>
                <FL label={type==="part"?"Cost Price":"—"}/>
                {type==="part"
                  ? <input className="inp" type="number" value={newCost} onChange={e=>setNewCost(e.target.value)} placeholder="0.00"/>
                  : <div style={{height:38}}/>}
              </div>
              <div>
                <FL label="Sell Price"/>
                <input className="inp" type="number" value={newSell} onChange={e=>setNewSell(e.target.value)} placeholder="0.00"/>
              </div>
            </FG>
            {type==="part"&&(
              <label style={{display:"flex",alignItems:"center",gap:8,marginBottom:12,padding:"8px 10px",borderRadius:8,background:"var(--surface2)",cursor:"pointer",fontSize:12}}>
                <input type="checkbox" className="chk" checked={newPerCyl} onChange={e=>setNewPerCyl(e.target.checked)}/>
                <span>🔧 Qty = number of cylinders <span style={{color:"var(--text3)"}}>(spark plugs, injectors, coils…) — asks per job instead of defaulting to 1</span></span>
              </label>
            )}
            <div style={{display:"flex",gap:8}}>
              <button className="btn btn-ghost btn-sm" style={{flex:1}} onClick={()=>{setCreating(false);setEditingItem(null);}}>Cancel</button>
              <button className="btn btn-primary btn-sm" style={{flex:2}} onClick={editingItem?handleEditUpdate:handleCreateAndSelect} disabled={createSaving||!!skuDup} title={skuDup?"SKU already exists — change it or clear the SKU field":""}>
                {createSaving?(editingItem?"Saving...":"Creating..."):(editingItem?"✅ Save Changes":"✅ Create & Select")}
              </button>
            </div>
          </div>
        )}

        {selItem&&(
          <div style={{padding:"10px 12px",background:"rgba(96,165,250,.08)",borderRadius:8,border:"1px solid rgba(96,165,250,.2)",marginBottom:8,display:"flex",gap:10,alignItems:"center"}}>
            {selSource==="main"&&toImgUrl(selItem.image_url)
              ? <img src={toImgUrl(selItem.image_url)} alt="" referrerPolicy="no-referrer"
                  onClick={()=>setLightboxUrl(selItem.image_url)}
                  onError={e=>{e.target.style.display="none";e.target.nextSibling.style.display="flex";}}
                  style={{width:36,height:36,objectFit:"contain",borderRadius:6,background:"#f5f5f5",border:"1px solid var(--border)",cursor:"zoom-in",flexShrink:0}}/>
              : null}
            <div style={{fontSize:22,flexShrink:0,display:selSource==="main"&&toImgUrl(selItem.image_url)?"none":"flex"}}>{selSource==="main"?"🏭":type==="part"?"🔩":"🔧"}</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontWeight:600}}>
                {selItem.name}
                {selSource==="main"&&<span style={{marginLeft:6,fontSize:10,fontWeight:700,color:"var(--blue)",background:"rgba(96,165,250,.12)",borderRadius:4,padding:"1px 5px"}}>🏭 Main Inventory</span>}
              </div>
              {(selItem.sku||selItem.oe_number)&&<code style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--blue)"}}>{selItem.sku||selItem.oe_number}</code>}
              {type==="part"&&(selSource==="main"?mainStockBadge(selItem):stockBadge(selItem))}
            </div>
            <button className="btn btn-ghost btn-xs" style={{color:"var(--red)",flexShrink:0}}
              onClick={()=>{ setSelItem(null); setSelSource(null); setDesc(""); setPrice(""); }}>✕</button>
          </div>
        )}
      </div>

      <FD><FL label="Description *"/>
        <input ref={descRef} className="inp" value={desc} onChange={e=>setDesc(e.target.value)}
          placeholder={type==="part"?"Part name...":"Labour e.g. Oil change, brake pad replacement..."}/>
      </FD>
      {selItem?.qty_per_cylinder&&(
        <div style={{marginBottom:12,padding:"10px 12px",borderRadius:8,background:"rgba(251,191,36,.1)",border:"1px solid rgba(251,191,36,.35)"}}>
          <div style={{fontSize:12,fontWeight:700,color:"var(--yellow)",marginBottom:8}}>🔧 How many cylinders does this vehicle have?</div>
          {detectedCyl>0&&<div style={{fontSize:11,color:"var(--green)",marginBottom:8}}>✅ {savedCyl?"Remembered":engineCyl?"From engine no.":"Auto-detected"}: {detectedCyl} cylinders for this vehicle — change below if wrong</div>}
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            {[3,4,5,6,8,10,12].map(n=>(
              <button key={n} type="button" onClick={()=>{ setQty(n); onRememberCyl?.(n); }}
                style={{padding:"6px 14px",borderRadius:8,border:+qty===n?"1px solid var(--yellow)":"1px solid var(--border)",
                  background:+qty===n?"var(--yellow)":"var(--surface2)",color:+qty===n?"#000":"var(--text2)",
                  fontWeight:700,fontSize:13,cursor:"pointer"}}>{n}</button>
            ))}
          </div>
        </div>
      )}
      {type==="part"&&selItem&&!selItem.qty_per_cylinder&&isOilPart(selItem.name)&&(
        <div style={{marginBottom:12,padding:"10px 12px",borderRadius:8,background:"rgba(251,191,36,.1)",border:"1px solid rgba(251,191,36,.35)"}}>
          <div style={{fontSize:12,fontWeight:700,color:"var(--yellow)",marginBottom:8}}>🛢️ Litres of oil for this vehicle (Qty = litres)</div>
          {oilL>0&&<div style={{fontSize:11,color:"var(--green)",marginBottom:8}}>✅ {savedOil?"Remembered":"From engine no. (check it)"}: {oilL} L — change below if wrong</div>}
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            {[3,3.5,4,4.5,5,5.5,6,6.5,7,8].map(n=>(
              <button key={n} type="button" onClick={()=>{ setQty(n); onRememberOil?.(n); }}
                style={{padding:"6px 12px",borderRadius:8,border:+qty===n?"1px solid var(--yellow)":"1px solid var(--border)",
                  background:+qty===n?"var(--yellow)":"var(--surface2)",color:+qty===n?"#000":"var(--text2)",
                  fontWeight:700,fontSize:13,cursor:"pointer"}}>{n}</button>
            ))}
          </div>
          {/* Don't know the litres? Look it up — VIN is copied for sites that ask for it */}
          <div style={{marginTop:10,paddingTop:8,borderTop:"1px dashed rgba(251,191,36,.35)"}}>
            <div style={{fontSize:11,color:"var(--text3)",marginBottom:6}}>Don't know the litres? Look it up:</div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
              {(()=>{
                const q=encodeURIComponent([vehicleLabel||vehicleMake,vehicleYear,"engine oil capacity litres"].filter(Boolean).join(" "));
                const copyVin=()=>{ if(vehicleVin){ try{navigator.clipboard.writeText(vehicleVin);}catch{} alert(`VIN copied!\n\n${vehicleVin}\n\nPaste it into the VIN field on the website.`); } };
                const links=[
                  {label:"Google",icon:"🔍",href:`https://www.google.com/search?q=${q}`},
                  {label:"WolfOil",icon:"🛢️",href:"https://za.wolfoil.com/en-us/oil-finder",vin:true},
                  {label:"Castrol",icon:"🟢",href:`https://www.castrol.com/en_za/south-africa/home/product-finder.html?q=${encodeURIComponent([vehicleLabel||vehicleMake,(String(vehicleEngine||"").match(/\b\d\.\d\b/)||[""])[0]].filter(Boolean).join(" ")).replace(/%20/g,"+")}&page=landing`},
                  {label:"Shell",icon:"🐚",href:(()=>{
                    // Shell LubeMatch is an embedded app: the page hash carries base64 of a path relative to
                    // the iframe — "#/za/en-za/search/vehicle?search=<text>" opens vehicle search pre-filled.
                    const text=[vehicleLabel||vehicleMake,(String(vehicleEngine||"").match(/\b\d\.\d\b/)||[""])[0]].filter(Boolean).join(" ");
                    const rel=`#/za/en-za/search/vehicle?search=${encodeURIComponent(text)}`;
                    const b64=btoa(String.fromCharCode(...new TextEncoder().encode(rel)));
                    return `https://www.shell.co.za/motorists/oils-lubricants/lubematch.html#iframe=${encodeURIComponent(b64)}`;
                  })()},
                  {label:"Images",icon:"🖼️",href:`https://www.google.com/search?tbm=isch&q=${q}`},
                ];
                return links.map(l=>(
                  <button key={l.label} type="button"
                    onClick={()=>{ if(l.vin) copyVin(); window.open(l.href,"_blank","noopener"); }}
                    style={{padding:"5px 10px",borderRadius:99,border:"1px solid var(--border)",background:"var(--surface2)",color:"var(--text2)",fontSize:12,fontWeight:600,cursor:"pointer"}}>
                    {l.icon} {l.label}{l.vin&&vehicleVin?" · copies VIN":""}
                  </button>
                ));
              })()}
            </div>
          </div>
        </div>
      )}
      <FG>
        <div><FL label="Qty"/><input className="inp" type="number" value={qty} onChange={e=>setQty(e.target.value)} min="0.5" step="0.5"
          style={(selItem?.qty_per_cylinder||(type==="part"&&isOilPart(selItem?.name)))&&!(+qty>0)?{borderColor:"var(--yellow)"}:{}}/></div>
        <div><FL label={`Unit ${type==="part"?"Price":"Rate"}`}/><input className="inp" type="number" value={price} onChange={e=>setPrice(e.target.value)} placeholder="0.00"/></div>
        <div><FL label="Total"/><input className="inp" value={fmtAmt(total)} readOnly style={{color:"var(--accent)",fontWeight:700,fontFamily:"Rajdhani,sans-serif"}}/></div>
      </FG>

      <div style={{display:"flex",gap:10,marginTop:18}}>
        {justAdded&&<div style={{flex:"0 0 100%",textAlign:"center",fontSize:13,color:"var(--green)",fontWeight:600,padding:"4px 0"}}>✅ Added! You can add another.</div>}
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>Done</button>
        <button className="btn btn-primary" style={{flex:2}} onClick={handleSave} disabled={saving}>
          {saving?"Saving...":("✅ Add "+(type==="part"?"Part":"Labour"))}
        </button>
      </div>

      {lightboxUrl&&<ImgLightbox url={lightboxUrl} onClose={()=>setLightboxUrl(null)}/>}
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════
// WS SUPPLIER INVOICES PAGE
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// WS SPARE SHOP TAB
// ═══════════════════════════════════════════════════════════════
const WS_SHOP_PAGE_SIZE=20;
function WsShopCartThumb({item}) {
  const img=toImgUrl(item.image_url);
  const [lb,setLb]=useState(false);
  if(!img) return <div style={{width:52,height:52,flexShrink:0,borderRadius:8,background:"var(--surface3,#eee)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:22}}>🔩</div>;
  return (<>
    <img src={img} alt="" loading="lazy" referrerPolicy="no-referrer"
      onClick={()=>setLb(true)}
      onError={e=>{e.target.style.display="none";}}
      style={{width:52,height:52,objectFit:"contain",borderRadius:8,background:"#fff",border:"1px solid var(--border)",cursor:"zoom-in",flexShrink:0}}/>
    {lb&&<ImgLightbox urls={partPhotoUrls(item)} onClose={()=>setLb(false)}/>}
  </>);
}
function WsShopCheckoutModal({localCart,mainCart,requestCart=[],wsProfile,Cs,onConfirm,onClose}) {
  const [confirming,setConfirming]=useState(false);
  const [notes,setNotes]=useState("");
  const [result,setResult]=useState(null);
  const [errMsg,setErrMsg]=useState("");
  const localTotal=localCart.reduce((s,i)=>s+i.price*i.qty,0);
  const confirm=async()=>{
    setConfirming(true);
    setErrMsg("");
    try{
      const res=await onConfirm({localItems:localCart,mainItems:mainCart,requestItems:requestCart,notes});
      setResult(res||{});
    }catch(err){
      setErrMsg(err?.message||"Save failed — check console for details");
    }
    setConfirming(false);
  };
  if(result) return (
    <Overlay onClose={onClose}>
      <div style={{maxWidth:480,width:"100%",background:"var(--surface)",borderRadius:16,padding:28,boxShadow:"var(--shadow-lg)"}}>
        <div style={{fontSize:18,fontWeight:800,marginBottom:18}}>✅ Done</div>
        {result.localOid&&<div style={{marginBottom:12,padding:"12px 16px",background:"rgba(52,211,153,.1)",border:"1px solid rgba(52,211,153,.3)",borderRadius:10}}>
          <div style={{fontWeight:700,color:"var(--green)",marginBottom:4}}>🏪 Local Order Placed</div>
          <div style={{fontSize:13,color:"var(--text2)"}}>Order #{result.localOid} sent to branch for processing.</div>
        </div>}
        {result.bsrId&&<div style={{marginBottom:12,padding:"12px 16px",background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.3)",borderRadius:10}}>
          <div style={{fontWeight:700,color:"var(--blue)",marginBottom:4}}>🏭 Head Office Request Sent</div>
          <div style={{fontSize:13,color:"var(--text2)",marginBottom:10}}>The main branch will confirm stock and contact you at {wsProfile.phone||wsProfile.whatsapp||"your saved number"}.</div>
          {(wsProfile.phone||wsProfile.whatsapp)&&<a href={waLink(wsProfile.phone||wsProfile.whatsapp,"",wsProfile.whatsapp_country_code)} target="_blank" rel="noreferrer"
            style={{display:"inline-block",padding:"8px 16px",background:"#25D366",color:"#fff",borderRadius:8,fontSize:13,fontWeight:700,textDecoration:"none"}}>💬 Open WhatsApp</a>}
        </div>}
        <button className="btn btn-primary" style={{width:"100%",marginTop:10}} onClick={onClose}>Close</button>
      </div>
    </Overlay>
  );
  return (
    <Overlay onClose={onClose}>
      <div style={{maxWidth:520,width:"100%",background:"var(--surface)",borderRadius:16,padding:28,boxShadow:"var(--shadow-lg)",maxHeight:"90vh",overflowY:"auto"}}>
        <MHead title="Review Your Order" onClose={onClose}/>
        {localCart.length>0&&<div style={{marginBottom:20}}>
          <div style={{fontWeight:700,fontSize:14,color:"var(--green)",marginBottom:10}}>🏪 Local Stock — Order Now</div>
          {localCart.map(i=>(
            <div key={i.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 12px",background:"var(--surface2)",borderRadius:8,marginBottom:6}}>
              <WsShopCartThumb item={i}/>
              <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,fontSize:13}}>{i.name}</div>{i.sku&&<div style={{fontSize:11,color:"var(--text3)"}}>{i.sku}</div>}</div>
              <div style={{textAlign:"right",flexShrink:0}}><div style={{fontSize:13,color:"var(--text2)"}}>×{i.qty}</div><div style={{fontWeight:700,fontSize:13}}>{Cs}{(i.price*i.qty).toFixed(2)}</div></div>
            </div>
          ))}
          <div style={{textAlign:"right",fontWeight:800,fontSize:15,marginTop:6}}>Total: {Cs}{localTotal.toFixed(2)}</div>
        </div>}
        {requestCart.length>0&&<div style={{marginBottom:20}}>
          <div style={{fontWeight:700,fontSize:14,color:"var(--accent)",marginBottom:6}}>📦 Out of Stock — Request from Branch</div>
          <div style={{fontSize:12,color:"var(--text2)",marginBottom:10}}>These items are currently out of stock. The branch will be notified to restock or source them.</div>
          {requestCart.map(i=>(
            <div key={i.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 12px",background:"rgba(255,122,46,.06)",border:"1px solid rgba(255,122,46,.2)",borderRadius:8,marginBottom:6}}>
              <WsShopCartThumb item={i}/>
              <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,fontSize:13}}>{i.name}</div>{i.sku&&<div style={{fontSize:11,color:"var(--text3)"}}>{i.sku}</div>}</div>
              <div style={{fontSize:13,color:"var(--text2)",flexShrink:0}}>×{i.qty}</div>
            </div>
          ))}
        </div>}
        {mainCart.length>0&&<div style={{marginBottom:20}}>
          <div style={{fontWeight:700,fontSize:14,color:"var(--blue)",marginBottom:6}}>🏭 Head Office — Request</div>
          <div style={{fontSize:12,color:"var(--text2)",marginBottom:10}}>These items will be requested from head office. They'll confirm stock and contact you before ordering.</div>
          {mainCart.map(i=>(
            <div key={i.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 12px",background:"rgba(96,165,250,.06)",border:"1px solid rgba(96,165,250,.2)",borderRadius:8,marginBottom:6}}>
              <WsShopCartThumb item={i}/>
              <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,fontSize:13}}>{i.name}</div>{i.sku&&<div style={{fontSize:11,color:"var(--text3)"}}>{i.sku}</div>}</div>
              <div style={{fontSize:13,color:"var(--text2)",flexShrink:0}}>×{i.qty}</div>
            </div>
          ))}
          <div style={{marginTop:8,fontSize:12,color:"var(--text3)"}}>📱 We'll contact: {wsProfile.phone||wsProfile.whatsapp||"(no phone on profile)"}{wsProfile.email?` · ${wsProfile.email}`:""}</div>
        </div>}
        <div style={{marginBottom:16}}>
          <label style={{fontSize:12,fontWeight:600,color:"var(--text2)",display:"block",marginBottom:4}}>Notes (optional)</label>
          <textarea className="inp" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Any special instructions…" rows={2} style={{width:"100%",resize:"vertical"}}/>
        </div>
        {errMsg&&<div style={{marginBottom:14,padding:"12px 14px",background:"rgba(239,68,68,.12)",border:"1px solid rgba(239,68,68,.4)",borderRadius:10,fontSize:13,color:"var(--red)",wordBreak:"break-word"}}>
          <strong>❌ Save failed:</strong><br/>{errMsg}
        </div>}
        <div style={{display:"flex",gap:10}}>
          <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" style={{flex:2}} disabled={confirming} onClick={confirm}>
            {confirming?"Processing…":localCart.length>0&&mainCart.length>0?"✅ Place Order & Send Request":mainCart.length>0?"📋 Send Request to Main":"✅ Place Order"}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

// Module-level cache so spare shop parts survive WorkshopPage remounts (tab switches)
const _spCache={data:null,branchId:null,ts:null};

function WsSpareShopTab({linkedBranch,linkedBranchId,mainBranchId,settings,onPlaceShopOrder,wsProfile={},subActive=false,vehicles=[],partFitments=[],initialMake="",initialModel="",initialCode="",initialVin="",initialEngineNo="",initialReg="",initialJobId="",initialJobLabel="",initialJobCustomer="",ads=[],userCtx=null,onClearJobFilter,onFitmentsRemoved,onEditPart,onDeletePart,onAddPart}) {
  const showSku=!!linkedBranch?.show_supplier_sku;
  const [search,setSearch]=useState("");
  const [cart,setCart]=useState([]);
  const [showCheckout,setShowCheckout]=useState(false);
  const cachedMatch=_spCache.branchId===linkedBranchId&&_spCache.data;
  const [loading,setLoading]=useState(!cachedMatch);
  const [myRequests,setMyRequests]=useState([]);
  // Per-request set of quote-line indices the workshop wants to actually order —
  // {[requestId]: number[]} — undefined means "not touched yet, treat as all selected"
  // so the default behaviour (accept everything) is unchanged until someone unchecks a line.
  const [acceptSel,setAcceptSel]=useState({});
  const [printLabelPart,setPrintLabelPart]=useState(null);
  const [shelfModal,setShelfModal]=useState(false);
  const [adminUnlocked,setAdminUnlocked]=useState(false);
  const [showUnlock,setShowUnlock]=useState(false);
  const [unlockPw,setUnlockPw]=useState("");
  const [unlockErr,setUnlockErr]=useState("");
  const [unlockLoading,setUnlockLoading]=useState(false);
  const wsId=wsProfile?.id?String(wsProfile.id):null;
  const prevReqStatusRef=useRef({});
  const [reqsRefreshKey,setReqsRefreshKey]=useState(0);
  useEffect(()=>{
    if(!wsId)return;
    const fetchReqs=()=>{
      api.cacheInvalidate("branch_stock_requests");
      api.get("branch_stock_requests",`workshop_id=eq.${wsId}&status=not.in.(completed,cancelled)&select=*&order=created_at.desc`).then(reqs=>{
        if(!Array.isArray(reqs))return;
        setMyRequests(reqs);
        // If any request just became "quoted", bust branch_stock cache and reload shop parts
        const newQuoted=reqs.some(r=>r.status==="quoted"&&prevReqStatusRef.current[r.id]!=="quoted");
        if(newQuoted){
          api.cacheInvalidate("branch_stock");
          api.cacheInvalidate("parts");
          setRefreshKey(k=>k+1);
        }
        const statusMap={};
        reqs.forEach(r=>{statusMap[r.id]=r.status;});
        prevReqStatusRef.current=statusMap;
      }).catch(()=>{});
    };
    fetchReqs();
    const timer=setInterval(fetchReqs,30000);
    return()=>clearInterval(timer);
  },[wsId,reqsRefreshKey]);
  const [shopParts,setShopPartsRaw]=useState(cachedMatch?_spCache.data:[]);
  const setShopParts=(d)=>{_spCache.data=d;_spCache.branchId=linkedBranchId;_spCache.ts=Date.now();setShopPartsRaw(d);};
  // Only fetch columns shown in the UI — avoids transferring large unused fields over mobile data
  const SP_COLS="id,sku,name,brand,stock,price,image_url,photos,image,bin_location,category,chinese_desc,make,model,year_range,oe_number";
  // Chunked id=in.() fetch — scales to any fitment count without falling back
  // to a full-catalog scan (was 28s+ on the 44k-row parts table for vehicles
  // like Ford Ranger that have hundreds of fitted parts)
  const SP_CHUNK=300;
  const fetchPartsByIds=(ids,extra="")=>{
    if(!ids||ids.length===0) return Promise.resolve([]);
    const chunks=[];
    for(let i=0;i<ids.length;i+=SP_CHUNK) chunks.push(ids.slice(i,i+SP_CHUNK));
    return Promise.all(chunks.map(c=>
      api.get("parts",`${extra}id=in.(${c.join(",")})&select=${SP_COLS}&order=sku.asc`).catch(()=>[])
    )).then(pages=>pages.flat());
  };
  // Standalone "Find parts for my car" search (VehicleSearchBar) only ever matches within
  // whatever's already in shopParts — but shopParts is fetched by branch_id (own + main
  // branch only), so fitment-linked parts with no branch_id (catalog-wide/head-office
  // items) are never loaded and silently vanish from the results even though the fitment
  // match itself (computed straight from part_fitments) found them correctly. Backfill
  // any matched ids missing from shopParts before applying the filter.
  const onVehicleSearchFilter=(ids)=>{
    if(!ids||ids.size===0){ setVehicleFilterIds(ids); setPage(0); return; }
    const have=new Set(shopParts.map(p=>String(p.id)));
    const missing=[...ids].filter(id=>id!=="__none__"&&!have.has(id));
    if(missing.length===0){ setVehicleFilterIds(ids); setPage(0); return; }
    fetchPartsByIds(missing).then(extra=>{
      if(extra.length>0) setShopParts([...shopParts,...extra]);
      setVehicleFilterIds(ids);
      setPage(0);
    });
  };
  const [page,setPage]=useState(0);
  const [vehicleFilterIds,setVehicleFilterIds]=useState(null);
  const [stockOnly,setStockOnly]=useState(false);
  // ── Admin "doesn't fit" shortcut: unlink a part from the vehicle(s) currently picked above ──
  const [pickedVeh,setPickedVeh]=useState(null);        // {make,model,vehicles[]} from the vehicle search bar (browse mode)
  const [selFits,setSelFits]=useState([]);               // fresh part_fitments rows (with id) for the picked vehicle(s)
  const [unlinkArm,setUnlinkArm]=useState(null);         // part id armed for the "click again" confirmation
  const [hiddenIds,setHiddenIds]=useState(()=>new Set()); // parts unlinked in this view — hidden right away
  // jobMode: came from a job card with a pre-set vehicle — hide VehicleSearchBar
  const jobMode=!!initialMake;
  // The exact vehicle(s) the list is showing: from the job-card filter, or the vehicle search bar's pick.
  const selVeh=jobMode
    ?((initialCode||initialModel)?vehicles.filter(v=>normMake(v.make)===normMake(initialMake)&&(initialCode?v.code===initialCode:(v.code===initialModel||v.model===initialModel))):[])
    :(pickedVeh?.vehicles||[]);
  const selVehKey=selVeh.map(v=>v.id).join(",");
  // Only when Admin is unlocked: fetch this vehicle's links fresh (with ids) so each card knows if it can be unlinked.
  useEffect(()=>{
    if(!adminUnlocked||!selVehKey){ setSelFits([]); return; }
    let dead=false;
    api.fresh("part_fitments",`vehicle_id=in.(${selVehKey})&select=id,part_id,vehicle_id`)
      .then(r=>{ if(!dead) setSelFits(Array.isArray(r)?r:[]); }).catch(()=>{});
    return ()=>{dead=true;};
  },[adminUnlocked,selVehKey]);
  const selLinked=new Set(selFits.map(f=>String(f.part_id)));
  const unlinkFromSel=async(p)=>{
    setUnlinkArm(null);
    const rows=selFits.filter(f=>String(f.part_id)===String(p.id));
    if(!rows.length) return;
    try{
      for(const r of rows){
        const res=await api.delete("part_fitments","id",r.id);
        if(res&&!Array.isArray(res)&&(res.code||res.message)) throw new Error(res.message||res.code);
      }
      const gone=new Set(rows.map(r=>String(r.id)));
      setSelFits(prev=>prev.filter(f=>!gone.has(String(f.id))));
      setHiddenIds(prev=>new Set(prev).add(String(p.id)));
      setVehicleFilterIds(prev=>{ if(!prev) return prev; const n=new Set(prev); n.delete(String(p.id)); return n.size?n:new Set(["__none__"]); });
      onFitmentsRemoved&&onFitmentsRemoved(rows);
    }catch(e){ alert("Unlink failed: "+(e.message||e)); }
  };
  const [lightbox,setLightbox]=useState(null);
  const [refreshKey,setRefreshKey]=useState(0);
  const [refreshing,setRefreshing]=useState(false);
  const [loadElapsed,setLoadElapsed]=useState(0);
  const loadStartRef=useRef(null);
  const EST_LOAD_S=10;
  const Cs=curSym(settings?.currency||"ZAR R");
  const [cacheAge,setCacheAge]=useState(()=>_spCache.ts?Math.floor((Date.now()-_spCache.ts)/60000):null);
  useEffect(()=>{
    const t=setInterval(()=>setCacheAge(_spCache.ts?Math.floor((Date.now()-_spCache.ts)/60000):null),30000);
    return()=>clearInterval(t);
  },[]);

  // Elapsed-time ticker while loading
  useEffect(()=>{
    if(!loading){setLoadElapsed(0);return;}
    loadStartRef.current=Date.now();
    setLoadElapsed(0);
    const t=setInterval(()=>setLoadElapsed(Math.floor((Date.now()-loadStartRef.current)/1000)),500);
    return()=>clearInterval(t);
  },[loading]);

  useEffect(()=>{
    if(!linkedBranchId){setLoading(false);setShopParts([]);return;}
    // Skip loading spinner if we have cached data (tab switch) — only show it for first load or explicit refresh
    const hasCached=_spCache.branchId===linkedBranchId&&Array.isArray(_spCache.data)&&_spCache.data.length>0;
    if(!hasCached) setLoading(true);
    const COLS=SP_COLS;
    // When coming from a job card (initialMake set), pre-filter by vehicle fitments so we only
    // download parts that fit the vehicle instead of the entire catalog — critical on SA mobile data
    // Always re-fetch part_fitments fresh from DB in job mode — the in-memory
    // partFitments prop reflects whatever was last loaded in THIS session, so a
    // fitment added/removed from another login (the common case: whoever edits
    // Inventory is rarely the same session as whoever's viewing this job) would
    // otherwise stay invisible here until a full app reload.
    const getFitments=async()=>{
      if(!initialMake||vehicles.length===0) return partFitments;
      const _im=normMake(initialMake);
      const matchV=(!initialModel?vehicles.filter(v=>normMake(v.make)===_im):initialCode?vehicles.filter(v=>normMake(v.make)===_im&&v.code===initialCode):((bc=vehicles.filter(v=>normMake(v.make)===_im&&v.code===initialModel))=>bc.length>0?bc:vehicles.filter(v=>normMake(v.make)===_im&&v.model===initialModel))());
      if(!matchV.length) return partFitments;
      const vIds=matchV.map(v=>String(v.id));
      const FC=50;const fchunks=[];for(let i=0;i<vIds.length;i+=FC)fchunks.push(vIds.slice(i,i+FC));
      const pages=await Promise.all(fchunks.map(c=>api.fresh("part_fitments",`vehicle_id=in.(${c.join(",")})&select=part_id,vehicle_id`).catch(()=>[])));
      return pages.flat();
    };
    getFitments().then(currentFitments=>{
    let idFilter=null;
    let jobModeMatchV=[];
    if(initialMake&&vehicles.length>0){
      const _im2=normMake(initialMake);
      jobModeMatchV=(!initialModel?vehicles.filter(v=>normMake(v.make)===_im2):initialCode?vehicles.filter(v=>normMake(v.make)===_im2&&v.code===initialCode):((bc=vehicles.filter(v=>normMake(v.make)===_im2&&v.code===initialModel))=>bc.length>0?bc:vehicles.filter(v=>normMake(v.make)===_im2&&v.model===initialModel))());
      if(currentFitments.length>0&&jobModeMatchV.length>0){
        const vIds=new Set(jobModeMatchV.map(v=>String(v.id)));
        const fitIds=[...new Set(currentFitments.filter(f=>vIds.has(String(f.vehicle_id))).map(f=>String(f.part_id)))];
        if(fitIds.length>0) idFilter=fitIds;
      }
    }
    // jobMode with no fitment match (vehicle/make-model not found in vehicles or
    // part_fitments) must NOT fall back to the full catalog — that's only correct
    // for standalone browse mode (no vehicle context at all). Method 3 below still
    // covers make/model-field matches even when idFilter is empty.
    // Fetch branch_stock for both linked and main branch so we find records regardless
    // of which branch_id the admin used when clicking "Set Stock" in the inventory view.
    const bsIds=[linkedBranchId,...(mainBranchId&&mainBranchId!==linkedBranchId?[mainBranchId]:[])];
    const fetches=[
      idFilter
        ? fetchPartsByIds(idFilter,`branch_id=eq.${linkedBranchId}&`)
        : jobMode
          ? Promise.resolve([])
          : api.get("parts",`branch_id=eq.${linkedBranchId}&select=${COLS}&order=sku.asc`).catch(()=>[]),
      api.get("branch_stock",`branch_id=in.(${bsIds.join(",")})&select=id,part_id,stock,price,bin_location,branch_id`).catch(()=>[]),
      // Fetch from ALL branches in both modes — job mode scoped by fitment ids,
      // standalone mode fetches main-branch catalog (scoped to avoid full 44k-row scan)
      idFilter
        ? fetchPartsByIds(idFilter)
        : jobMode
          ? Promise.resolve([])
          : mainBranchId&&mainBranchId!==linkedBranchId
            ? api.get("parts",`branch_id=eq.${mainBranchId}&select=${COLS}&order=sku.asc`).catch(()=>[])
            : Promise.resolve([]),
    ];
    Promise.all(fetches).then(([ownParts,bStock,mainParts])=>{
      const bStockArr=Array.isArray(bStock)?bStock:[];
      const ownArr=Array.isArray(ownParts)?ownParts:[];
      const mainArr=Array.isArray(mainParts)?mainParts:[];
      // Build map by part_id, preferring the linked-branch record over the main-branch record
      const bStockMap={};
      bStockArr.forEach(bs=>{
        const k=String(bs.part_id);
        if(!bStockMap[k]||String(bs.branch_id)===String(linkedBranchId)) bStockMap[k]=bs;
      });
      // For local parts (branch_stock exists), use branch qty exclusively — don't leak global catalog stock
      const applyBs=p=>{const bs=bStockMap[String(p.id)];return bs?{...p,stock:bs.stock??0,price:bs.price??p.price,bin_location:bs.bin_location||p.bin_location}:p;};
      // A part is "local" (this workshop's own branch, can buy now) only if branch_stock
      // exists specifically for the linked branch — a branch_stock row that only exists
      // at the main/Head Office branch must NOT count as local.
      // Parts with no local branch_stock entry are "main" (Head Office, request only).
      const srcOf=p=>{
        const bs=bStockMap[String(p.id)];
        return bs&&String(bs.branch_id)===String(linkedBranchId)?"local":"main";
      };
      const seen=new Set(ownArr.map(p=>String(p.id)));
      const mainOnlyArr=mainArr.filter(p=>!seen.has(String(p.id)));
      const linkedParts=[...ownArr.map(applyBs),...mainOnlyArr.map(applyBs)];
      const allSeen=new Set(linkedParts.map(p=>String(p.id)));
      const finalize=(extra=[])=>{
        const combined=[
          ...ownArr.map(p=>({...applyBs(p),_source:srcOf(p)})),
          ...mainOnlyArr.map(p=>({...applyBs(p),_source:srcOf(p)})),
          ...extra.filter(p=>!allSeen.has(String(p.id))).map(p=>({...applyBs(p),_source:"other"})),
        ];
        setShopParts(combined);
        setLoading(false);
        setRefreshing(false);
        setCacheAge(0);
      };
      // Only fetch parts missing from both ownArr and mainArr (rare edge case)
      const missingIds=bStockArr.map(bs=>String(bs.part_id)).filter(id=>!allSeen.has(id));
      if(missingIds.length>0) fetchPartsByIds(missingIds).then(finalize);
      else finalize();
    });
    }); // end getFitments().then
  },[linkedBranchId,mainBranchId,refreshKey]);

  // When in job mode, filter to fitment-linked parts only.
  // No text/model matching — that risks showing parts for the wrong variant.
  useEffect(()=>{
    if(!jobMode||!initialMake) return;
    const _imLower=normMake(initialMake);
    const matchV=vehicles.filter(v=>
      normMake(v.make)===_imLower&&(!initialModel||(initialCode?v.code===initialCode:(v.code===initialModel||v.model===initialModel)))
    );
    const vIds=[...new Set(matchV.map(v=>String(v.id)))];
    if(!vIds.length){ setVehicleFilterIds(new Set(["__none__"])); return; }
    let cancelled=false;
    // Fetch fresh — this is a separate filter from the shopParts fetch above (it drives
    // the final display filter at render time) and was silently relying on the stale
    // partFitments prop, so a part fitment-linked after this session's initial load
    // still showed up in shopParts but then got filtered back out here.
    (async()=>{
      const FC=50;const fchunks=[];for(let i=0;i<vIds.length;i+=FC)fchunks.push(vIds.slice(i,i+FC));
      const pages=await Promise.all(fchunks.map(c=>api.fresh("part_fitments",`vehicle_id=in.(${c.join(",")})&select=part_id`).catch(()=>[])));
      const fitIds=new Set(pages.flat().map(f=>String(f.part_id)));
      // Zero matches means "no fitment data for this vehicle", not "no filter active" —
      // use a sentinel so it doesn't fall through to showing the whole catalog
      if(!cancelled) setVehicleFilterIds(fitIds.size>0?fitIds:new Set(["__none__"]));
    })();
    return()=>{cancelled=true;};
  },[jobMode,initialMake,initialModel,initialCode,vehicles,refreshKey]);

  const _dispV=initialCode?vehicles.find(v=>normMake(v.make)===normMake(initialMake)&&v.code===initialCode):null;
  const _dispYear=_dispV?((_dispV.year_from||"")+(_dispV.year_to&&_dispV.year_to!==_dispV.year_from?`–${_dispV.year_to}`:"")).trim():"";

  // "Search all cars" — server-side catalog search that ignores the vehicle filter,
  // for parts listed under another model that also fit this car. Needed because in
  // job mode only this vehicle's fitted parts are downloaded (data-saving).
  const [allCarsSearch,setAllCarsSearch]=useState(false);
  const [extraResults,setExtraResults]=useState([]);
  const [extraLoading,setExtraLoading]=useState(false);
  useEffect(()=>{
    if(!jobMode||!allCarsSearch){setExtraResults([]);return;}
    const term=search.trim();
    if(term.length<2){setExtraResults([]);return;}
    let dead=false;
    setExtraLoading(true);
    const t=setTimeout(async()=>{
      const esc=term.replace(/[%,()*]/g," ").replace(/\s+/g," ").trim();
      const branchIds=[linkedBranchId,...(mainBranchId&&mainBranchId!==linkedBranchId?[mainBranchId]:[])].filter(Boolean);
      const res=await api.get("parts",`branch_id=in.(${branchIds.join(",")})&or=(name.ilike.*${esc}*,sku.ilike.*${esc}*,oe_number.ilike.*${esc}*,brand.ilike.*${esc}*,category.ilike.*${esc}*)&select=id,sku,name,brand,stock,price,image_url,photos,image,bin_location,category,chinese_desc,make,model,year_range,oe_number&order=sku.asc&limit=60`).catch(()=>[]);
      if(!dead){ setExtraResults(Array.isArray(res)?res:[]); setExtraLoading(false); }
    },400);
    return ()=>{dead=true;clearTimeout(t);};
  },[jobMode,allCarsSearch,search,linkedBranchId,mainBranchId]);

  const q=search.trim().toLowerCase();
  const baseFiltered=(q
    ?shopParts.filter(p=>(p.name||"").toLowerCase().includes(q)||(p.sku||"").toLowerCase().includes(q)||(p.brand||"").toLowerCase().includes(q)||(p.category||"").toLowerCase().includes(q))
    :shopParts
  ).filter(p=>!vehicleFilterIds||vehicleFilterIds.has(String(p.id)))
   .filter(p=>!hiddenIds.has(String(p.id)))
   .filter(p=>!stockOnly||p.stock>0);
  // Parts from other cars matching the search, appended with an "Other car" tag
  const baseIds=new Set(baseFiltered.map(p=>String(p.id)));
  const extraMatches=(jobMode&&allCarsSearch&&q)
    ? extraResults
        .filter(p=>!baseIds.has(String(p.id)))
        .filter(p=>!stockOnly||p.stock>0)
        .map(p=>({...p,_otherCar:true}))
    : [];
  const filtered=[...baseFiltered,...extraMatches];

  const addToCart=(p)=>setCart(prev=>{
    const ex=prev.find(i=>i.id===p.id);
    if(ex) return prev.map(i=>i.id===p.id?{...i,qty:i.qty+1}:i);
    return [...prev,{id:p.id,sku:p.sku,name:p.name,price:+p.price||0,qty:1,_source:p._source||"local",image_url:p.image_url,photos:p.photos}];
  });
  const removeFromCart=(id)=>setCart(prev=>prev.filter(i=>i.id!==id));
  const qtyCart=(id,qty)=>setCart(prev=>prev.map(i=>i.id===id?{...i,qty:Math.max(1,+qty||1)}:i));
  const localCart=cart.filter(i=>i._source==="local");
  const requestCart=cart.filter(i=>i._source==="request");
  const mainCart=cart.filter(i=>i._source!=="local"&&i._source!=="request");
  const cartTotal=localCart.reduce((s,i)=>s+i.price*i.qty,0);
  const cartCount=cart.reduce((s,i)=>s+i.qty,0);

  const sortedFiltered=[...filtered].sort((a,b)=>(a.sku||"").localeCompare(b.sku||""));
  const paged=sortedFiltered.slice(page*WS_SHOP_PAGE_SIZE,(page+1)*WS_SHOP_PAGE_SIZE);

  const doUnlock=async()=>{
    if(!unlockPw.trim()){setUnlockErr("Enter admin password");return;}
    setUnlockLoading(true);setUnlockErr("");
    const res=await api.get("users",`role=eq.admin&password=eq.${encodeURIComponent(unlockPw)}&select=id`).catch(()=>[]);
    setUnlockLoading(false);
    if(Array.isArray(res)&&res.length>0){
      setAdminUnlocked(true);setShowUnlock(false);setUnlockPw("");
    } else {
      setUnlockErr("Incorrect admin password");
    }
  };

  return (
    <div>
      {!(wsProfile?.hide_ads&&subActive)&&<AdBanner ads={ads} page="spareshop" userCtx={userCtx} homeLoc={wsProfile}/>}
      {lightbox&&<ImgLightbox url={lightbox.url} urls={lightbox.urls} name={lightbox.name} onClose={()=>setLightbox(null)}/>}
      {showUnlock&&(
        <Overlay onClose={()=>{setShowUnlock(false);setUnlockPw("");setUnlockErr("");}}>
          <MHead title="🔐 Admin Unlock" onClose={()=>{setShowUnlock(false);setUnlockPw("");setUnlockErr("");}}/>
          <p style={{fontSize:13,color:"var(--text2)",marginBottom:14}}>Enter admin password to enable part editing in this session.</p>
          <FD>
            <FL label="Admin Password"/>
            <input className="inp" type="password" value={unlockPw} autoFocus
              onChange={e=>setUnlockPw(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&doUnlock()}
              placeholder="Admin password"/>
          </FD>
          {unlockErr&&<div style={{color:"var(--red)",fontSize:12,marginTop:4}}>{unlockErr}</div>}
          <div style={{display:"flex",gap:10,marginTop:18}}>
            <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{setShowUnlock(false);setUnlockPw("");setUnlockErr("");}}>Cancel</button>
            <button className="btn btn-primary" style={{flex:2}} disabled={unlockLoading} onClick={doUnlock}>{unlockLoading?"Checking…":"Unlock"}</button>
          </div>
        </Overlay>
      )}
      {showCheckout&&<WsShopCheckoutModal
        localCart={localCart} mainCart={mainCart} requestCart={requestCart}
        wsProfile={wsProfile} Cs={Cs}
        onConfirm={async({localItems,mainItems,requestItems,notes})=>{
          const res=await onPlaceShopOrder?.({localItems,mainItems,requestItems,notes,linkedBranchId,mainBranchId,jobId:initialJobId||null,jobLabel:initialJobLabel||"",jobCustomer:initialJobCustomer||""});
          if(res&&(res.localOid||res.bsrId)) setCart([]);
          return res||{};
        }}
        onClose={()=>setShowCheckout(false)}
      />}

      {/* My pending requests */}
      {myRequests.length>0&&<div style={{marginBottom:16}}>
        <div style={{fontWeight:700,fontSize:13,color:"var(--text2)",marginBottom:8}}>🔄 My Requests</div>
        {myRequests.map(r=>{
          const replyItems=Array.isArray(r.reply_items)?r.reply_items:[];
          const items=Array.isArray(r.items)?r.items:[];
          const Cs=curSym(settings?.currency||"ZAR R");
          const isQuoted=r.status==="quoted";
          const isDispatched=r.status==="dispatched"||r.status==="confirmed";
          const borderColor={pending:"var(--border)",quoted:"var(--purple)",confirmed:"var(--blue)",dispatched:"var(--green)",cancelled:"var(--red)"}[r.status]||"var(--border)";
          const statusMap={pending:{l:"Pending",c:"var(--orange)"},quoted:{l:"Quoted",c:"var(--purple)"},confirmed:{l:"Confirmed",c:"var(--blue)"},dispatched:{l:"Ready",c:"var(--green)"},cancelled:{l:"Cancelled",c:"var(--red)"}};
          const sm=statusMap[r.status]||{l:r.status,c:"var(--text3)"};
          const patchReq=async(data)=>{
            await api.patch("branch_stock_requests","id",r.id,data);
            api.cacheInvalidate("branch_stock_requests");
            const fresh=await api.get("branch_stock_requests",`workshop_id=eq.${wsProfile?.id}&status=not.in.(completed,cancelled)&select=*&order=created_at.desc`).catch(()=>[]);
            if(Array.isArray(fresh))setMyRequests(fresh);
          };
          const selIdxs=acceptSel[r.id]!==undefined?acceptSel[r.id]:replyItems.map((_,i)=>i);
          const toggleSel=(idx)=>setAcceptSel(prev=>{
            const cur=prev[r.id]!==undefined?prev[r.id]:replyItems.map((_,i)=>i);
            const next=cur.includes(idx)?cur.filter(x=>x!==idx):[...cur,idx].sort((a,b)=>a-b);
            return {...prev,[r.id]:next};
          });
          const acceptSelected=()=>{
            if(selIdxs.length===0)return;
            const newItems=items.filter((_,i)=>selIdxs.includes(i));
            const newReplyItems=replyItems.filter((_,i)=>selIdxs.includes(i));
            const declined=replyItems.filter((_,i)=>!selIdxs.includes(i)).map(it=>it.name);
            patchReq({
              status:"confirmed",confirmed_at:new Date().toISOString(),
              items:newItems,reply_items:newReplyItems,
              ...(declined.length?{reply_notes:`${r.reply_notes?r.reply_notes+" | ":""}Not ordered: ${declined.join(", ")}`}:{}),
            });
          };
          return (
            <div key={r.id} className="card" style={{marginBottom:10,padding:14,borderLeft:`3px solid ${borderColor}`}}>
              {/* Header row */}
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,marginBottom:replyItems.length>0||items.length>0?10:0}}>
                <div>
                  <div style={{fontWeight:700,fontSize:13}}>{items.map(i=>i.name).join(", ")}</div>
                  {(r.job_label||r.job_customer||r.job_id)&&(
                    <div style={{fontSize:11,color:"var(--blue)",fontWeight:600,marginTop:3,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                      {r.job_id&&<code style={{fontFamily:"DM Mono,monospace",fontSize:10,color:"var(--text3)",fontWeight:400}}>{r.job_id}</code>}
                      {r.job_label&&<span>🚗 {r.job_label}</span>}
                      {r.job_customer&&<span>👤 {r.job_customer}</span>}
                    </div>
                  )}
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>
                    {fmtD(r.created_at)}{r.reply_at&&<span> · Quoted {fmtD(r.reply_at)}</span>}
                  </div>
                </div>
                <div style={{display:"flex",gap:6,alignItems:"center",flexShrink:0}}>
                  <span style={{fontSize:11,fontWeight:700,padding:"2px 8px",borderRadius:99,background:`${sm.c}20`,color:sm.c}}>{sm.l}</span>
                  <button className="btn btn-danger btn-xs" title="Remove" onClick={async()=>{await api.delete("branch_stock_requests","id",r.id);setMyRequests(prev=>prev.filter(x=>x.id!==r.id));}}>🗑️</button>
                </div>
              </div>

              {/* Quote details */}
              {replyItems.length>0&&<div style={{marginBottom:10,padding:"8px 10px",background:"rgba(167,139,250,.06)",border:"1px solid rgba(167,139,250,.2)",borderRadius:8}}>
                <div style={{fontSize:11,fontWeight:700,color:"var(--purple)",marginBottom:6,textTransform:"uppercase",letterSpacing:".05em"}}>💬 Quote</div>
                {replyItems.map((it,i)=>{
                  const avColor={in_stock:"var(--green)",can_source:"var(--yellow)",not_available:"var(--red)"}[it.availability]||"var(--text3)";
                  const avLabel={in_stock:"✅ In Stock",can_source:"🔍 Can Source",not_available:"❌ Not Available"}[it.availability]||it.availability;
                  const checked=selIdxs.includes(i);
                  return(
                    <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"4px 0",borderBottom:i<replyItems.length-1?"1px solid var(--border)":"none",gap:8,flexWrap:"wrap",opacity:isQuoted&&!checked?.5:1}}>
                      <div style={{fontSize:13,fontWeight:600,display:"flex",alignItems:"center",gap:7}}>
                        {isQuoted&&<input type="checkbox" className="chk" checked={checked} onChange={()=>toggleSel(i)}/>}
                        {it.name}{it.sku&&<span style={{fontSize:11,color:"var(--text3)",fontWeight:400,marginLeft:2,fontFamily:"DM Mono,monospace"}}>{it.sku}</span>}
                      </div>
                      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                        <span style={{fontSize:11,fontWeight:600,padding:"1px 6px",borderRadius:99,background:`${avColor}18`,color:avColor}}>{avLabel}</span>
                        {it.availability!=="not_available"&&+it.price>0&&<span style={{fontSize:14,fontWeight:800,color:"var(--accent)"}}>{Cs}{(+it.price).toFixed(2)}</span>}
                        {it.notes&&<span style={{fontSize:11,color:"var(--text3)"}}>({it.notes})</span>}
                      </div>
                    </div>
                  );
                })}
                {r.reply_notes&&<div style={{fontSize:12,color:"var(--text2)",marginTop:6}}>📝 {r.reply_notes}</div>}
              </div>}

              {/* Actions */}
              <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                {isQuoted&&<>
                  <button className="btn btn-primary btn-sm" disabled={selIdxs.length===0} onClick={acceptSelected}>
                    ✅ Accept {selIdxs.length}/{replyItems.length} Item{replyItems.length!==1?"s":""}
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={()=>patchReq({status:"cancelled"})}>✕ Decline All</button>
                </>}
                {r.status==="confirmed"&&<span style={{fontSize:12,color:"var(--blue)",fontWeight:600}}>✅ Confirmed — branch is preparing your parts</span>}
                {r.status==="dispatched"&&<span style={{fontSize:12,color:"var(--green)",fontWeight:700}}>📦 Parts are ready for collection!</span>}
                {r.status==="pending"&&<span style={{fontSize:12,color:"var(--orange)"}}>⏳ Waiting for quote…</span>}
                {r.status==="cancelled"&&<span style={{fontSize:12,color:"var(--red)"}}>✕ Cancelled</span>}
              </div>
            </div>
          );
        })}
      </div>}

      {/* Print Part Label inline modal */}
      {printLabelPart&&(()=>{
        const p=printLabelPart;
        const [bin,setBin_]=[p._bin||p.bin_location||"",v=>setPrintLabelPart(prev=>({...prev,_bin:v}))];
        const [supCode,setSupCode_]=[p._supCode||"",v=>setPrintLabelPart(prev=>({...prev,_supCode:v}))];
        const [copies,setCopies_]=[p._copies||1,v=>setPrintLabelPart(prev=>({...prev,_copies:v}))];
        return (
          <Overlay onClose={()=>setPrintLabelPart(null)}>
            <MHead title="🏷️ Print Part Label" sub={p.name} onClose={()=>setPrintLabelPart(null)}/>
            <FD><FL label="Part SKU"/><div style={{fontFamily:"DM Mono,monospace",fontSize:13,color:"var(--accent)",padding:"6px 0"}}>{p.sku||"—"}</div></FD>
            <FD><FL label="Bin / Location"/><input className="inp" value={bin} onChange={e=>setBin_(e.target.value)} placeholder="e.g. A1-02"/></FD>
            <FD><FL label="Supplier Code (optional)"/><input className="inp" value={supCode} onChange={e=>setSupCode_(e.target.value)} placeholder="e.g. SUP-4567"/></FD>
            <FD><FL label="Number of copies"/><input className="inp" type="number" min="1" max="999" value={copies} onChange={e=>setCopies_(+e.target.value||1)}/></FD>
            <div style={{fontSize:12,color:"var(--text3)",marginTop:4}}>
              Size: 50×50mm or 40×30mm (2 across) — pick in the print window
            </div>
            <div style={{display:"flex",gap:10,marginTop:18}}>
              <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setPrintLabelPart(null)}>Cancel</button>
              <button className="btn btn-primary" style={{flex:2}} onClick={()=>{
                const total=Math.max(1,+copies||1);
                const labels=Array.from({length:total},(_,i)=>({
                  sku:p.sku||"",name:p.name||"",binLocation:bin,supplierCode:supCode,
                  invoiceNo:"",seq:total>1?`${i+1}/${total}`:"",
                }));
                openPartLabelsWindow(labels,{
                  widthMm:wsProfile?.part_label_w||settings?.part_label_w||98,
                  heightMm:wsProfile?.part_label_h||settings?.part_label_h||45,
                  shopName:wsProfile?.name||settings?.shop_name||"",
                });
              }}>🖨️ Open Print Window</button>
            </div>
          </Overlay>
        );
      })()}

      {/* Shelf label inline modal */}
      {shelfModal&&(()=>{
        const [binName,setBinName_]=[shelfModal._bin||"",v=>setShelfModal(prev=>({...prev,_bin:v}))];
        const [desc,setDesc_]=[shelfModal._desc||"",v=>setShelfModal(prev=>({...prev,_desc:v}))];
        return (
          <Overlay onClose={()=>setShelfModal(false)}>
            <MHead title="📋 Print Shelf Label" onClose={()=>setShelfModal(false)}/>
            <FD><FL label="Shelf / Bin Name *"/><input className="inp" value={binName} onChange={e=>setBinName_(e.target.value)} placeholder="e.g. A1-02"/></FD>
            <FD><FL label="Description (optional)"/><input className="inp" value={desc} onChange={e=>setDesc_(e.target.value)} placeholder="e.g. Engine Parts"/></FD>
            <div style={{fontSize:12,color:"var(--text3)",marginTop:4}}>
              Size: 50×50mm or 40×30mm (2 across) — pick in the print window
            </div>
            {binName&&<div style={{marginTop:10,background:"var(--surface2)",borderRadius:8,border:"1px solid var(--border)",padding:10}}>
              <div style={{display:"flex",alignItems:"center",gap:10,border:"2px solid var(--text)",borderRadius:6,overflow:"hidden",background:"#fff"}}>
                <div style={{width:44,height:44,flexShrink:0,background:"var(--surface3)",display:"flex",alignItems:"center",justifyContent:"center",borderRight:"2px solid var(--text)",fontSize:20}}>▦</div>
                <div style={{flex:1,padding:"4px 8px"}}>
                  <div style={{fontFamily:"DM Mono,monospace",fontWeight:900,fontSize:20,letterSpacing:2,color:"#111",lineHeight:1}}>{binName}</div>
                  {desc&&<div style={{fontSize:11,color:"#555",marginTop:3,textTransform:"uppercase",letterSpacing:".05em"}}>{desc}</div>}
                </div>
              </div>
              <div style={{fontSize:11,color:"var(--text3)",marginTop:5,textAlign:"center"}}>Preview (QR code generates at print time)</div>
            </div>}
            <div style={{display:"flex",gap:10,marginTop:18}}>
              <button className="btn btn-ghost" style={{flex:1}} onClick={()=>setShelfModal(false)}>Cancel</button>
              <button className="btn btn-primary" style={{flex:2}} disabled={!binName.trim()} onClick={()=>{
                openShelfLabelWindow({binName,description:desc},{
                  widthMm:wsProfile?.shelf_label_w||settings?.shelf_label_w||70,
                  heightMm:wsProfile?.shelf_label_h||settings?.shelf_label_h||45,
                });
              }}>🖨️ Open Print Window</button>
            </div>
          </Overlay>
        );
      })()}

      {/* Sticky toolbar */}
      <div style={{position:"sticky",top:-26,zIndex:40,background:"var(--bg)",paddingTop:10,paddingBottom:12,marginBottom:6,marginLeft:-26,marginRight:-26,paddingLeft:26,paddingRight:26,borderBottom:"1px solid var(--border)"}}>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <input className="inp" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}
            placeholder="Search parts…" style={{flex:"1 1 180px",maxWidth:280}}/>
          {search&&<button className="btn btn-ghost btn-sm" onClick={()=>{setSearch("");setPage(0);}} style={{color:"var(--accent)"}}>✕ Clear</button>}
          <div style={{display:"flex",border:"1px solid var(--border)",borderRadius:8,overflow:"hidden",flexShrink:0}}>
            <button onClick={()=>{setStockOnly(false);setPage(0);}} style={{padding:"7px 12px",border:"none",cursor:"pointer",fontSize:12,fontWeight:!stockOnly?700:400,background:!stockOnly?"var(--accent)":"transparent",color:!stockOnly?"#fff":"var(--text2)"}}>All</button>
            <button onClick={()=>{setStockOnly(true);setPage(0);}} style={{padding:"7px 12px",border:"none",cursor:"pointer",fontSize:12,fontWeight:stockOnly?700:400,background:stockOnly?"var(--accent)":"transparent",color:stockOnly?"#fff":"var(--text2)"}}>In Stock</button>
          </div>
          {adminUnlocked&&<button className="btn btn-ghost btn-sm" style={{flexShrink:0}} onClick={()=>setShelfModal({})} title="Print shelf/bin label">📋 Shelf Label</button>}
          {onAddPart&&adminUnlocked&&(
            <button className="btn btn-sm" style={{flexShrink:0,background:"var(--green)",color:"#fff",border:"none",fontWeight:700,borderRadius:8,boxShadow:"0 2px 10px rgba(52,211,153,.35)"}}
              title="Add a new part to the spare shop catalog"
              onClick={()=>{
                const code=(_dispV?.code||initialCode||"").toUpperCase();
                onAddPart({
                  _initialF:{sku:code?`${code}-`:""},
                  ...(initialMake?{_tab:"fitment",_fitSearch:`${initialMake} ${_dispV?.model||initialModel||""}`.trim()}:{}),
                });
              }}>➕ Add Part</button>
          )}
          <button className="btn btn-ghost btn-sm" style={{flexShrink:0}} disabled={refreshing} title="Reload all inventory and requests from server"
            onClick={()=>{
              api.cacheInvalidate("parts");
              api.cacheInvalidate("branch_stock");
              api.cacheInvalidate("branch_stock_requests");
              api.cacheInvalidate("part_fitments");
              _spCache.data=null;_spCache.branchId=null;
              setRefreshing(true);
              setRefreshKey(k=>k+1);
              setReqsRefreshKey(k=>k+1);
            }}>
            <span style={refreshing?{display:"inline-block",animation:"spin 1s linear infinite"}:{}}>{refreshing?"⟳":"↻"}</span>{refreshing?" Refreshing…":" Refresh All"}
          </button>
          {!loading&&!refreshing&&cacheAge!==null&&(
            <span style={{fontSize:11,color:cacheAge>=5?"var(--yellow)":"var(--text3)",flexShrink:0,display:"flex",alignItems:"center",gap:4}}>
              {cacheAge>=5?"⚠️":"🕐"} {cacheAge===0?"Just updated":cacheAge===1?"1 min ago":`${cacheAge} mins ago`}
              {cacheAge>=5&&<span style={{color:"var(--yellow)"}}>— stock &amp; price may differ</span>}
            </span>
          )}
          <button className="btn btn-primary" style={{marginLeft:"auto",flexShrink:0}} onClick={()=>setShowCheckout(true)} disabled={!cart.length}>
            🛒 {cartCount>0?`(${cartCount}) `:""}{ (mainCart.length>0||requestCart.length>0)&&localCart.length>0?"Checkout & Request":(mainCart.length>0||requestCart.length>0)?"Send Request":"Checkout"}
          </button>
          {onEditPart&&(
            adminUnlocked
              ? <button title="Admin mode active — click to lock" style={{background:"none",border:"none",cursor:"pointer",fontSize:16,padding:"4px 6px",opacity:.7,flexShrink:0}} onClick={()=>setAdminUnlocked(false)}>🔓</button>
              : <button title="Admin unlock" style={{background:"none",border:"none",cursor:"pointer",fontSize:16,padding:"4px 6px",opacity:.25,flexShrink:0}} onClick={()=>setShowUnlock(true)}>🔒</button>
          )}
        </div>
      </div>

      {/* Vehicle filter */}
      {jobMode&&initialMake?(()=>{
        const matchV=vehicles.filter(v=>
          normMake(v.make)===normMake(initialMake)&&(!initialModel||v.code===initialModel||v.model===initialModel)
        );
        const photos=matchV.find(v=>v.photo_front||v.photo_rear||v.photo_side)||matchV[0];
        const photoList=[
          {url:photos?.photo_front,label:"Front"},
          {url:photos?.photo_rear, label:"Rear"},
          {url:photos?.photo_side, label:"Side"},
        ];
        return (
          <div style={{marginBottom:14}}>
            {photos&&(photos.photo_front||photos.photo_rear||photos.photo_side)&&(
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6,marginBottom:10}}>
                {photoList.map(({url,label})=>(
                  <div key={label} style={{position:"relative",borderRadius:8,overflow:"hidden",
                    background:"var(--surface3)",height:195}}>
                    {url
                      ?<DriveImg url={url} alt={label}
                          style={{width:"100%",height:"100%",objectFit:"contain",cursor:"zoom-in"}}
                          onClick={()=>{
                            const all=photoList.filter(p=>p.url);
                            setLightbox({url:url,name:label,photos:all,idx:all.findIndex(p=>p.url===url&&p.label===label)||0});
                          }}/>
                      :<div style={{width:"100%",height:"100%",display:"flex",alignItems:"center",
                          justifyContent:"center",color:"var(--text3)",fontSize:11}}>No photo</div>}
                    <div style={{position:"absolute",bottom:0,left:0,right:0,
                      background:"rgba(0,0,0,.5)",color:"#fff",fontSize:10,
                      textAlign:"center",padding:"2px 0",fontWeight:600}}>{label}</div>
                  </div>
                ))}
              </div>
            )}
            <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",padding:"8px 12px",
              background:"rgba(29,78,216,.07)",border:"1px solid rgba(29,78,216,.2)",borderRadius:10}}>
              <span style={{fontSize:13,fontWeight:700,color:"var(--blue)"}}>
                🚗 {initialMake}{_dispV?` · ${_dispV.code}`:initialModel?` · ${initialModel}`:""}
                {_dispV&&<span style={{fontWeight:700,color:"#ef4444",marginLeft:6}}>{_dispV.model}{_dispYear?` · ${_dispYear}`:""}</span>}
                <span style={{marginLeft:8}}>— {filtered.length} part{filtered.length!==1?"s":""} found</span>
              </span>
              <button className="btn btn-ghost btn-sm" style={{color:"var(--accent)",marginLeft:"auto"}}
                onClick={()=>onClearJobFilter?.()}>
                🔍 Search Other Car
              </button>
            </div>
          </div>
        );
      })():(
        <VehicleSearchBar vehicles={vehicles} partFitments={partFitments} parts={shopParts}
          t={{}} onFilter={onVehicleSearchFilter} onSelection={setPickedVeh}
          vin={initialVin} engineNo={initialEngineNo} reg={initialReg}
          user={userCtx?.id?{id:userCtx.id}:null}/>
      )}

      {/* Cross-car search toggle — find parts listed under other models that also fit */}
      {jobMode&&q&&(
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:12,padding:"8px 12px",borderRadius:10,fontSize:12,
          background:allCarsSearch?"rgba(255,122,46,.08)":"var(--surface2)",
          border:`1px solid ${allCarsSearch?"rgba(255,122,46,.35)":"var(--border)"}`}}>
          {allCarsSearch?(
            <>
              <span style={{fontWeight:700,color:"var(--accent)"}}>🌍 Searching all cars</span>
              <span style={{color:"var(--text3)"}}>
                {extraLoading?"searching catalog…":`${extraMatches.length} part${extraMatches.length!==1?"s":""} from other cars — tagged 🔀 below, check fitment before ordering`}
              </span>
              <button className="btn btn-ghost btn-xs" style={{marginLeft:"auto",flexShrink:0}} onClick={()=>setAllCarsSearch(false)}>↩ This car only</button>
            </>
          ):(
            <>
              <span style={{color:"var(--text3)"}}>Only searching parts fitted to this car.</span>
              <button className="btn btn-ghost btn-xs" style={{marginLeft:"auto",flexShrink:0,color:"var(--accent)",border:"1px solid rgba(255,122,46,.35)",fontWeight:700}}
                onClick={()=>setAllCarsSearch(true)}>🌍 Search all cars for "{search.trim()}"</button>
            </>
          )}
        </div>
      )}

      {!jobMode&&vehicleFilterIds&&<div style={{fontSize:12,color:"var(--blue)",marginBottom:12,fontWeight:600}}>
        🚗 {filtered.length} parts match your vehicle
      </div>}

      {loading
        ? (()=>{
            const pct=Math.min(96,Math.round((loadElapsed/EST_LOAD_S)*100));
            const remaining=Math.max(0,EST_LOAD_S-loadElapsed);
            return(
              <div style={{textAlign:"center",padding:"60px 24px"}}>
                <div style={{fontSize:36,marginBottom:16}}>🏪</div>
                <div style={{fontWeight:700,fontSize:15,marginBottom:6}}>Loading inventory…</div>
                <div style={{fontSize:13,color:"var(--text3)",marginBottom:22,minHeight:20}}>
                  {remaining>0?`About ${remaining}s remaining`:"Almost done…"}
                </div>
                <div style={{width:"100%",maxWidth:320,margin:"0 auto 10px",height:7,background:"var(--surface3)",borderRadius:4,overflow:"hidden"}}>
                  <div style={{height:"100%",width:`${pct}%`,background:"var(--accent)",borderRadius:4,transition:"width .5s ease"}}/>
                </div>
                <div style={{fontSize:11,color:"var(--text3)"}}>{loadElapsed}s elapsed</div>
              </div>
            );
          })()
        : filtered.length===0
        ? <div style={{textAlign:"center",padding:40,color:"var(--text3)"}}>
            {search||vehicleFilterIds?"No parts match your search":"No parts found for this branch"}
            {jobMode&&q&&!allCarsSearch&&(
              <div style={{marginTop:12}}>
                <button className="btn btn-primary btn-sm" onClick={()=>setAllCarsSearch(true)}>🌍 Search all cars for "{search.trim()}"</button>
              </div>
            )}
          </div>
        : <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:14}}>
            {paged.map(p=>{
              const inCart=cart.find(i=>i.id===p.id);
              const img=toImgUrl(p.image_url);
              return (
                <div key={p.id} className="card card-hover" style={{padding:16,borderColor:inCart?"var(--accent)":"var(--border)",boxShadow:inCart?"var(--glow)":"none",display:"flex",flexDirection:"column"}}>
                  {img
                    ? <div style={{marginBottom:12,flexShrink:0}}>
                        <img src={img} alt={p.name}
                          style={{width:"100%",height:120,objectFit:"contain",background:"#fff",borderRadius:9,cursor:"zoom-in",display:"block"}}
                          loading="lazy"
                          onClick={()=>setLightbox({urls:partPhotoUrls(p),name:p.name})}
                          onError={e=>e.target.parentNode.style.display="none"}/>
                      </div>
                    : <div style={{width:"100%",height:90,background:"var(--surface2)",borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",fontSize:38,marginBottom:12,flexShrink:0}}>
                        {p.image||"🔩"}
                      </div>}
                  <div style={{flex:1}}>
                    <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:4}}>
                      <span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:99,
                        background:p._source==="local"?"rgba(52,211,153,.15)":"rgba(96,165,250,.15)",
                        color:p._source==="local"?"var(--green)":"var(--blue)"}}>
                        {p._source==="local"?"🏬 Local Stock":"🏭 Head Office"}
                      </span>
                      {p._otherCar&&<span title="Listed under another car — check fitment before ordering" style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:99,background:"rgba(255,122,46,.15)",color:"var(--accent)"}}>🔀 Other car</span>}
                    </div>
                    {showSku&&<div style={{fontSize:11,color:"var(--text3)",marginBottom:2,fontFamily:"DM Mono,monospace"}}>{p.sku}{p.brand?` · ${p.brand}`:""}</div>}
                    {!showSku&&p.brand&&<div style={{fontSize:11,color:"var(--text3)",marginBottom:2}}>{p.brand}</div>}
                    <div style={{fontSize:14,fontWeight:700,marginBottom:2,lineHeight:1.3}}>{p.name}</div>
                    {p.chinese_desc&&<div style={{fontSize:12,color:"var(--text2)",marginBottom:2}}>{p.chinese_desc}</div>}
                    {(p.make||p.model)&&(()=>{
                      const fitmentStr=[p.make,p.model,p.year_range].filter(Boolean).join(" · ");
                      return (
                        <div style={{fontSize:11,color:"var(--text3)",marginBottom:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}
                          title={fitmentStr}>🚗 {fitmentStr}</div>
                      );
                    })()}
                    {showSku&&p.oe_number&&(()=>{const codes=p.oe_number.split(",").map(s=>s.trim()).filter(Boolean);const more=codes.length-1;return(
                      <div style={{fontSize:11,color:"var(--text3)",marginBottom:4,fontFamily:"DM Mono,monospace",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}
                        title={p.oe_number}>OE: {codes[0]}{more>0?` +${more}`:""}</div>
                    );})()}
                  </div>
                  <div style={{marginTop:8}}>
                    {p._source==="local"
                      ?<div style={{fontSize:16,fontWeight:800,color:"var(--accent)",marginBottom:4}}>{Cs}{(+p.price||0).toFixed(2)}</div>
                      :<div style={{fontSize:12,color:"var(--text3)",marginBottom:4,fontStyle:"italic"}}>Price on request</div>}
                    <div style={{marginBottom:10}}>
                      {p._source==="local"
                        ?<span style={{fontSize:12,color:p.stock>0?"var(--green)":"var(--red)"}}>{p.stock>0?`${p.stock} in stock`:"Out of Stock"}</span>
                        :<span style={{fontSize:12,color:"var(--blue)"}}>Available at main branch</span>}
                    </div>
                    {inCart
                      ? <div style={{display:"flex",alignItems:"center",gap:7}}>
                          <button className="btn btn-ghost btn-xs" style={{padding:"6px 12px"}} onClick={()=>qtyCart(p.id,inCart.qty-1)}>−</button>
                          <span style={{flex:1,textAlign:"center",fontWeight:700,fontSize:16}}>{inCart.qty}</span>
                          <button className="btn btn-ghost btn-xs" style={{padding:"6px 12px"}} onClick={()=>qtyCart(p.id,inCart.qty+1)}>+</button>
                          <button className="btn btn-danger btn-xs" onClick={()=>removeFromCart(p.id)}>✕</button>
                        </div>
                      : p._source!=="local"
                      ? <button className="btn btn-sm" style={{width:"100%",background:"rgba(96,165,250,.15)",color:"var(--blue)",border:"1px solid rgba(96,165,250,.4)"}} onClick={()=>addToCart(p)}>+ Request from Main</button>
                      : p.stock===0
                      ? <button className="btn btn-sm" style={{width:"100%",background:"rgba(255,122,46,.12)",color:"var(--accent)",border:"1px solid rgba(255,122,46,.3)"}} onClick={()=>addToCart({...p,_source:"request"})}>📦 Request Stock</button>
                      : <button className="btn btn-primary" style={{width:"100%"}} onClick={()=>addToCart(p)}>Add to Cart</button>}
                    {onEditPart&&adminUnlocked&&<button className="btn btn-ghost btn-xs" style={{width:"100%",marginTop:6,fontSize:11}} onClick={()=>onEditPart(p)}>✏️ Edit / Add Photo</button>}
                    {adminUnlocked&&selLinked.has(String(p.id))&&(()=>{
                      const armed=unlinkArm===p.id;
                      const label=selVeh.length===1?(selVeh[0].code||selVeh[0].model):`${selVeh.length} vehicles`;
                      return(
                        <button className="btn btn-xs" style={{width:"100%",marginTop:6,fontSize:11,fontWeight:700,background:armed?"var(--red)":"rgba(239,68,68,.1)",color:armed?"#fff":"var(--red)",border:"1px solid var(--red)"}}
                          title="Remove this part's link to the selected vehicle only — the part itself stays in the catalogue"
                          onClick={()=>{ if(armed){ unlinkFromSel(p); } else { setUnlinkArm(p.id); setTimeout(()=>setUnlinkArm(a=>a===p.id?null:a),3000); } }}>
                          {armed?"✓ Click again to unlink":`✂ Doesn't fit ${label}`}
                        </button>
                      );
                    })()}
                    {onDeletePart&&adminUnlocked&&p.name?.startsWith("=")&&<button className="btn btn-danger btn-xs" style={{width:"100%",marginTop:6,fontSize:11}} onClick={()=>{if(window.confirm(`Delete "${p.name}" (${p.sku})? This cannot be undone.`))onDeletePart(p);}}>🗑️ Delete</button>}
                  </div>
                </div>
              );
            })}
          </div>
          {filtered.length>WS_SHOP_PAGE_SIZE&&(
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:14,flexWrap:"wrap",gap:10}}>
              <div style={{fontSize:13,color:"var(--text3)"}}>
                Showing {page*WS_SHOP_PAGE_SIZE+1}–{Math.min((page+1)*WS_SHOP_PAGE_SIZE,filtered.length)} of <strong style={{color:"var(--text)"}}>{filtered.length}</strong> parts
              </div>
              <div style={{display:"flex",gap:8,alignItems:"center"}}>
                <button className="btn btn-ghost btn-sm" disabled={page===0} onClick={()=>setPage(p=>p-1)}>← Prev</button>
                <span style={{fontSize:13,color:"var(--text2)",fontWeight:600,minWidth:80,textAlign:"center"}}>Page {page+1} / {Math.ceil(filtered.length/WS_SHOP_PAGE_SIZE)}</span>
                <button className="btn btn-ghost btn-sm" disabled={(page+1)*WS_SHOP_PAGE_SIZE>=filtered.length} onClick={()=>setPage(p=>p+1)}>Next →</button>
              </div>
            </div>
          )}
          {localCart.length>0&&!mainCart.length&&<div style={{textAlign:"right",fontSize:13,fontWeight:700,color:"var(--text2)",marginTop:10}}>Cart total: {Cs}{cartTotal.toFixed(2)}</div>}
          {mainCart.length>0&&<div style={{marginTop:10,fontSize:12,color:"var(--blue)",fontWeight:600}}>🏬 {mainCart.length} item{mainCart.length>1?"s":""} in cart from main branch — price on request</div>}
        </>
      }
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// WS SHOP REQUEST MODAL — workshop sends parts request to spare shop
// ═══════════════════════════════════════════════════════════════
function WsShopRequestModal({job, items=[], wsProfile={}, existingRequests=[], parts=[], settings={}, onSend, onClose, onRefresh}) {
  const partItems = items.filter(i=>i.type==="part"&&i.description?.trim());
  const [selected, setSelected] = useState(()=>new Set(partItems.map(i=>i.id)));
  const [photoUrls, setPhotoUrls] = useState({}); // {item.id: url}
  const [notes, setNotes] = useState("");
  const [phone, setPhone] = useState(settings.whatsapp||"");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [modalPartPhotoLightbox, setModalPartPhotoLightbox] = useState(null);

  const hasPending     = existingRequests.some(r=>r.status==="pending");
  const hasEscalated   = existingRequests.some(r=>r.status==="escalated");
  const hasMainReplied = existingRequests.some(r=>r.status==="main_replied");
  const hasReplied     = existingRequests.some(r=>r.status==="replied");
  const hasOrdered     = existingRequests.some(r=>r.status==="ordered");
  const hasAnyReply    = hasReplied||hasOrdered||hasMainReplied;

  // Build reply lookup: description (lower) → {available, price, notes, part_name, part_id, part_photo}
  const _safeJ=(v)=>{if(Array.isArray(v))return v;if(v&&typeof v==="object")return[v];try{return JSON.parse(v||"[]");}catch{return[];};};
  const replyMap={};
  existingRequests.forEach(req=>{
    const origItems=_safeJ(req.items);
    // Prefer main_reply_items when main stock has replied
    const mainReplyItems=_safeJ(req.main_reply_items);
    const replyItems=mainReplyItems.length>0?mainReplyItems:_safeJ(req.reply_items);
    replyItems.forEach((ri,idx)=>{
      const desc=(origItems[idx]?.description||ri.description||"").toLowerCase().trim();
      if(!desc) return;
      // Live lookup — try by ID first, then by SKU/OE number
      const skuHint2=(ri.sku||origItems[idx]?.sku||"").toLowerCase().trim();
      const linkedById2=ri.part_id?parts.find(p=>String(p.id)===String(ri.part_id)):null;
      const linkedBySku2=!linkedById2&&skuHint2?parts.find(p=>(p.sku||"").toLowerCase()===skuHint2||(p.oe_number||"").toLowerCase()===skuHint2):null;
      const linkedPart=linkedById2||linkedBySku2;
      const linkedPhotos=_safeJ(linkedPart?.photos);
      const resolvedPhoto=linkedPhotos[0]
        || linkedPart?.photo_url
        || linkedPart?.image_url
        || linkedPart?.image_1
        || ri.part_photo
        || "";
      const resolvedPhotos=linkedPhotos.length?linkedPhotos:[resolvedPhoto].filter(Boolean);
      const resolvedSku=linkedPart?.sku||linkedPart?.oe_number||ri.sku||"";
      if(!replyMap[desc]||+ri.price>0) replyMap[desc]={
        available:!!ri.available, price:+ri.price||0,
        notes:ri.notes||"", part_name:ri.part_name||linkedPart?.name||ri.description||"",
        sku:resolvedSku, part_id:ri.part_id||"", part_photo:resolvedPhoto, part_photos:resolvedPhotos,
        source:ri.source||null,
      };
    });
  });
  const [modalPartDetail, setModalPartDetail] = useState(null);

  const handleRefresh = async () => {
    if(!onRefresh) return;
    setRefreshing(true);
    try { await onRefresh(); } finally { setRefreshing(false); }
  };

  const toggleItem=(id)=>setSelected(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);return n;});

  const handleSend=async()=>{
    const chosenItems=partItems.filter(i=>selected.has(i.id));
    if(!chosenItems.length){alert("Select at least one part");return;}
    setSaving(true);
    try{
      const id=makeId("WSREQ");
      const jobCar=[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ");
      const payload={
        id, workshop_id:wsProfile.id||job.workshop_id||"",
        workshop_name:wsProfile.name||"Workshop",
        requester_name:wsProfile.requester_name||"",
        workshop_phone:wsProfile.phone||wsProfile.whatsapp||"",
        job_id:job.id, job_car:jobCar,
        job_complaint:job.complaint||job.customer_complaint||"",
        vin:job.vin||null, engine_no:job.engine_no||null,
        branch_id:wsProfile.linked_branch_id||null,
        items:JSON.stringify(chosenItems.map(i=>({
          description:i.description, sku:i.part_sku||"",
          qty:+i.qty||1, unit_price:+i.unit_price||0,
          photo_url:photoUrls[i.id]||"",
        }))),
        status:"pending", notes:notes||null,
        created_at:new Date().toISOString(),
      };
      await onSend(payload);
      // Open WhatsApp to spare shop
      if(phone.trim()){
        const parts=chosenItems.map((i,idx)=>`${idx+1}. ${i.description}${i.part_sku?` (${i.part_sku})`:""}  ×${i.qty}`).join("\n");
        const msg=`🔧 *Workshop Parts Request*\n\nWorkshop: *${wsProfile.name||"Workshop"}*\n🚗 ${jobCar||job.complaint||""}\n\nParts needed:\n${parts}${notes?`\n\nNote: ${notes}`:""}\n\nPlease check your parts system to reply.`;
        window.open(waLink(phone,msg),"_blank");
      }
    }finally{setSaving(false);}
  };

  return (
    <Overlay onClose={onClose}>
      <MHead title="📦 Request Parts from Spare Shop" onClose={onClose}/>

      {/* Status banner */}
      {hasOrdered&&<div style={{padding:"8px 14px",marginBottom:8,borderRadius:8,background:"rgba(22,163,74,.12)",border:"1px solid rgba(22,163,74,.35)",fontSize:12,color:"#16a34a",fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
        <span style={{flex:1}}>🛒 Order placed — PO created &amp; WhatsApp sent to spare shop</span>
        {onRefresh&&<button onClick={handleRefresh} disabled={refreshing} style={{padding:"2px 10px",borderRadius:6,border:"1px solid rgba(22,163,74,.4)",background:"none",color:"#16a34a",fontWeight:700,fontSize:11,cursor:"pointer",flexShrink:0}}>{refreshing?"…":"↻ Refresh"}</button>}
      </div>}
      {hasReplied&&!hasOrdered&&<div style={{padding:"8px 14px",marginBottom:8,borderRadius:8,background:"rgba(52,211,153,.12)",border:"1px solid rgba(52,211,153,.3)",fontSize:12,color:"#34d399",fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
        <span style={{flex:1}}>✅ Spare shop has replied — click the 🏪 green chip on a part then tap &ldquo;Order from Spare Shop&rdquo;</span>
        {onRefresh&&<button onClick={handleRefresh} disabled={refreshing} style={{padding:"2px 10px",borderRadius:6,border:"1px solid rgba(52,211,153,.4)",background:"none",color:"#34d399",fontWeight:700,fontSize:11,cursor:"pointer",flexShrink:0}}>{refreshing?"…":"↻ Refresh"}</button>}
      </div>}
      {hasPending&&!hasEscalated&&!hasMainReplied&&!hasReplied&&!hasOrdered&&<div style={{padding:"8px 14px",marginBottom:8,borderRadius:8,background:"rgba(255,154,92,.12)",border:"1px solid rgba(255,154,92,.3)",fontSize:12,color:"#f59e0b",fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
        <span style={{flex:1}}>⏳ Request sent — waiting for spare shop to reply</span>
        {onRefresh&&<button onClick={handleRefresh} disabled={refreshing} style={{padding:"2px 10px",borderRadius:6,border:"1px solid rgba(255,154,92,.4)",background:"none",color:"#f59e0b",fontWeight:700,fontSize:11,cursor:"pointer",flexShrink:0}}>{refreshing?"…":"↻ Check"}</button>}
      </div>}
      {hasEscalated&&!hasMainReplied&&!hasReplied&&!hasOrdered&&<div style={{padding:"8px 14px",marginBottom:8,borderRadius:8,background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.3)",fontSize:12,color:"var(--blue)",fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
        <span style={{flex:1}}>⬆️ Spare shop is checking with Main Stock — reply coming soon</span>
        {onRefresh&&<button onClick={handleRefresh} disabled={refreshing} style={{padding:"2px 10px",borderRadius:6,border:"1px solid rgba(96,165,250,.4)",background:"none",color:"var(--blue)",fontWeight:700,fontSize:11,cursor:"pointer",flexShrink:0}}>{refreshing?"…":"↻ Check"}</button>}
      </div>}
      {hasMainReplied&&!hasReplied&&!hasOrdered&&<div style={{padding:"8px 14px",marginBottom:8,borderRadius:8,background:"rgba(52,211,153,.1)",border:"1px solid rgba(52,211,153,.3)",fontSize:12,color:"#34d399",fontWeight:600,display:"flex",alignItems:"center",gap:8}}>
        <span style={{flex:1}}>📦 Main Stock has replied — see prices below</span>
        {onRefresh&&<button onClick={handleRefresh} disabled={refreshing} style={{padding:"2px 10px",borderRadius:6,border:"1px solid rgba(52,211,153,.4)",background:"none",color:"#34d399",fontWeight:700,fontSize:11,cursor:"pointer",flexShrink:0}}>{refreshing?"…":"↻ Refresh"}</button>}
      </div>}

      {/* Vehicle info */}
      {(job.vehicle_make||job.vehicle_year||job.vin)&&(
        <div style={{padding:"8px 12px",marginBottom:10,borderRadius:8,background:"rgba(96,165,250,.08)",border:"1px solid rgba(96,165,250,.2)",fontSize:12,display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <span style={{fontWeight:700,color:"var(--blue)"}}>🚗</span>
          <span style={{fontWeight:700,color:"var(--text)"}}>{[job.vehicle_year,job.vehicle_make,job.vehicle_model].filter(Boolean).join(" ")||"—"}</span>
          {job.vin&&<span style={{fontFamily:"DM Mono,monospace",fontSize:11,color:"var(--text3)",background:"var(--surface2)",borderRadius:5,padding:"2px 7px",border:"1px solid var(--border)"}}>VIN: {job.vin}</span>}
          {job.engine_no&&<span style={{fontSize:11,color:"var(--text3)"}}>Engine: <strong>{job.engine_no}</strong></span>}
        </div>
      )}

      {/* Part list */}
      <div style={{marginBottom:12}}>
        <div style={{fontSize:12,color:"var(--text3)",fontWeight:600,marginBottom:6}}>Select parts to include ({selected.size}/{partItems.length})</div>
        {partItems.length===0&&<div style={{color:"var(--text3)",fontSize:13,padding:"12px 0"}}>No parts on this job yet</div>}
        {partItems.map(item=>{
          const isSel=selected.has(item.id);
          const reply=replyMap[(item.description||"").toLowerCase().trim()];
          return (
            <div key={item.id} onClick={()=>toggleItem(item.id)}
              style={{display:"flex",alignItems:"flex-start",gap:10,padding:"10px 12px",borderRadius:8,marginBottom:6,cursor:"pointer",
                background:isSel?"rgba(52,211,153,.06)":"var(--surface2)",
                border:`1px solid ${isSel?"rgba(52,211,153,.3)":"var(--border)"}`,transition:"all .15s"}}>
              <input type="checkbox" readOnly checked={isSel} style={{marginTop:3,accentColor:"#34d399",flexShrink:0,width:16,height:16}}/>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontWeight:600,fontSize:13}}>{item.description}</div>
                {item.part_sku&&<code style={{fontSize:10,color:"var(--blue)",fontFamily:"DM Mono,monospace"}}>{item.part_sku}</code>}
                <div style={{fontSize:10,color:"var(--text3)"}}>Qty: {item.qty}</div>
                {/* Spare shop reply */}
                {hasAnyReply&&reply&&(
                  <div style={{marginTop:5,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                    {reply.available&&reply.price>0
                      ? <span onClick={e=>{e.stopPropagation();setModalPartDetail(reply);}}
                          style={{fontSize:12,fontWeight:700,color:"#ef4444",background:"rgba(239,68,68,.1)",border:"1px solid rgba(239,68,68,.3)",borderRadius:5,padding:"2px 8px",cursor:"pointer"}}>
                          🏪 R{reply.price.toLocaleString()}
                        </span>
                      : <span style={{fontSize:11,fontWeight:600,color:"#9ca3af",background:"rgba(156,163,175,.1)",border:"1px solid rgba(156,163,175,.25)",borderRadius:5,padding:"2px 8px"}}>
                          ✗ Not available
                        </span>
                    }
                    {reply.sku&&reply.available&&(
                      <code onClick={e=>{e.stopPropagation();setModalPartDetail(reply);}}
                        style={{fontFamily:"DM Mono,monospace",fontSize:10,color:"var(--blue)",background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.2)",borderRadius:5,padding:"2px 7px",cursor:"pointer"}}>
                        # {reply.sku}
                      </code>
                    )}
                    {reply.notes&&<span style={{fontSize:10,color:"var(--text3)",fontStyle:"italic"}}>{reply.notes}</span>}
                    {reply.source==="stock"&&<span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:5,background:"rgba(52,211,153,.13)",color:"#34d399",border:"1px solid rgba(52,211,153,.3)"}}>📦 Main Stock</span>}
                    {reply.source==="supplier"&&<span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:5,background:"rgba(96,165,250,.13)",color:"var(--blue)",border:"1px solid rgba(96,165,250,.3)"}}>🏭 Local Supplier</span>}
                  </div>
                )}
                {hasAnyReply&&!reply&&<div style={{marginTop:4,fontSize:10,color:"var(--text3)"}}>— no reply for this part</div>}
              </div>
              {/* Spare shop part photo thumbnail (when replied) */}
              {hasAnyReply&&reply?.part_photo&&reply?.available&&(
                <img src={toImgUrl(reply.part_photo)} alt=""
                  onClick={e=>{e.stopPropagation();setModalPartDetail(reply);}}
                  style={{width:64,height:64,objectFit:"cover",borderRadius:8,border:"2px solid rgba(239,68,68,.35)",flexShrink:0,cursor:"pointer"}}/>
              )}
              {/* Optional photo URL per item */}
              {isSel&&!hasAnyReply&&(
                <input className="inp" placeholder="Photo URL (optional)" value={photoUrls[item.id]||""}
                  onChange={e=>{e.stopPropagation();setPhotoUrls(p=>({...p,[item.id]:e.target.value}));}}
                  onClick={e=>e.stopPropagation()}
                  style={{width:160,fontSize:10,flexShrink:0}}/>
              )}
            </div>
          );
        })}
      </div>

      <FG>
        <FD><FL label="Note to spare shop (optional)"/>
          <textarea className="inp" rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Any extra info for the spare shop…" style={{resize:"vertical"}}/></FD>
        <FD><FL label="Spare shop WhatsApp number"/>
          <input className="inp" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+27 xx xxx xxxx"/>
          <div style={{fontSize:10,color:"var(--text3)",marginTop:2}}>A WhatsApp message will open after sending so the spare shop gets notified</div></FD>
      </FG>

      <div style={{display:"flex",gap:8,marginTop:16}}>
        <button className="btn btn-ghost" style={{flex:1}} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" style={{flex:2}} onClick={handleSend} disabled={saving||selected.size===0}>
          {saving?"Sending…":"📦 Send to Spare Shop"}
        </button>
      </div>

      {/* Part detail popup */}
      {modalPartDetail&&(
        <div style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(0,0,0,.65)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
          onClick={()=>setModalPartDetail(null)}>
          <div style={{background:"var(--surface)",borderRadius:16,width:"100%",maxWidth:380,padding:20,boxShadow:"0 8px 40px rgba(0,0,0,.45)"}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
              <div style={{fontSize:11,color:"#34d399",fontWeight:700,textTransform:"uppercase",letterSpacing:".06em"}}>🏪 Spare Shop Part</div>
              <button onClick={()=>setModalPartDetail(null)} style={{background:"none",border:"none",fontSize:18,cursor:"pointer",color:"var(--text3)",padding:4}}>✕</button>
            </div>
            {modalPartDetail.part_photo&&(
              <div style={{marginBottom:14,textAlign:"center"}}>
                <DriveImg url={modalPartDetail.part_photo} alt="" eager
                  style={{maxWidth:"100%",maxHeight:220,borderRadius:10,objectFit:"contain",border:"1px solid var(--border)",cursor:"pointer"}}
                  onClick={()=>setModalPartPhotoLightbox(modalPartDetail.part_photos?.length?modalPartDetail.part_photos:[modalPartDetail.part_photo])}/>
              </div>
            )}
            <div style={{fontWeight:700,fontSize:15,marginBottom:4}}>{modalPartDetail.part_name}</div>
            {modalPartDetail.sku&&(
              <div style={{marginBottom:8}}>
                <code style={{fontFamily:"DM Mono,monospace",fontSize:12,color:"var(--blue)",background:"rgba(96,165,250,.1)",border:"1px solid rgba(96,165,250,.2)",borderRadius:5,padding:"2px 8px"}}>
                  # {modalPartDetail.sku}
                </code>
              </div>
            )}
            {modalPartDetail.notes&&<div style={{fontSize:12,color:"var(--text3)",marginBottom:8}}>{modalPartDetail.notes}</div>}
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:"rgba(239,68,68,.1)",borderRadius:10,border:"1px solid rgba(239,68,68,.3)"}}>
              <span style={{fontSize:12,color:"var(--text3)",flex:1}}>Spare Shop Price</span>
              <span style={{fontFamily:"Rajdhani,sans-serif",fontWeight:800,fontSize:22,color:"#ef4444"}}>R{(+modalPartDetail.price||0).toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}
      {modalPartPhotoLightbox && (
        <ImgLightbox urls={modalPartPhotoLightbox} onClose={()=>setModalPartPhotoLightbox(null)}/>
      )}
    </Overlay>
  );
}


// Invite-another-workshop card: personal ?ref= link + QR, the reward on offer, and this workshop's own referral tally.
function RefInviteCard({wsId}){
  const [refs,setRefs]=useState(null); // null = loading
  const refUrl=`${window.location.origin}${window.location.pathname}?ref=${wsId}`;
  const qrSrc=`https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(refUrl)}&format=png&margin=1`;
  useEffect(()=>{
    let alive=true;
    (async()=>{
      // referral_rewarded may not exist yet (SQL not run) — fall back to the plain query
      let r=await api.get("workshop_profiles",`referred_by_user_id=eq.${wsId}&select=id,name,subscription_status,referral_rewarded`).catch(()=>null);
      if(!Array.isArray(r)) r=await api.get("workshop_profiles",`referred_by_user_id=eq.${wsId}&select=id,name,subscription_status`).catch(()=>[]);
      if(alive) setRefs(Array.isArray(r)?r:[]);
    })();
    return()=>{alive=false;};
  },[wsId]);
  const rewarded=(refs||[]).filter(r=>r.referral_rewarded).length;
  const pending=(refs||[]).filter(r=>!r.referral_rewarded).length;
  const shareText=`I run my workshop on VelGenius — job cards, quotes and invoices on my phone. Sign up with my link and get ${30+REF_NEWCOMER_BONUS_DAYS} days free:`;
  return(
    <div className="card" style={{marginBottom:14,padding:"12px 16px"}}>
      <div style={{fontWeight:700,fontSize:13,marginBottom:4,display:"flex",alignItems:"center",gap:8}}>🤝 Invite Another Workshop <HelpIcon topic="invite-workshop"/></div>
      <div style={{fontSize:12,color:"var(--text3)",marginBottom:10,lineHeight:1.6}}>
        🎁 <strong style={{color:"var(--accent)"}}>Earn {REF_REFERRER_REWARD_DAYS} free days</strong> for every workshop you invite that goes live — and they get <strong>{30+REF_NEWCOMER_BONUS_DAYS} days free</strong> instead of 30. Share your link or let them scan the QR.
      </div>
      <div style={{display:"flex",gap:14,alignItems:"center",flexWrap:"wrap"}}>
        <img src={qrSrc} width={96} height={96} alt="Invite QR" style={{borderRadius:8,background:"#fff",padding:4,border:"1px solid var(--border)",flexShrink:0}}/>
        <div style={{flex:1,minWidth:220,display:"flex",flexDirection:"column",gap:8}}>
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <code style={{fontSize:11,background:"var(--surface2)",padding:"6px 10px",borderRadius:6,flex:1,wordBreak:"break-all",color:"var(--blue)",fontFamily:"DM Mono,monospace"}}>{refUrl}</code>
            <button className="btn btn-ghost btn-sm" onClick={()=>navigator.clipboard?.writeText(refUrl).then(()=>alert("Link copied!"))}>📋 Copy</button>
            <a href={waLink("",`${shareText}
${refUrl}`)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none"}}>
              <button className="btn btn-ghost btn-sm" style={{color:"#25D366"}}>💬 WhatsApp</button>
            </a>
            {navigator.share&&(
              <button className="btn btn-ghost btn-sm" style={{color:"#25D366"}}
                onClick={()=>navigator.share({title:"Try VelGenius for your workshop",text:shareText,url:refUrl}).catch(()=>{})}>
                📤 Share
              </button>
            )}
          </div>
          {refs!==null&&(
            <div style={{fontSize:12,color:"var(--text2)"}}>
              {refs.length===0?"No invites yet — your first one earns a free month."
                :`${refs.length} invited · 🎁 ${rewarded} reward${rewarded!==1?"s":""} earned (${rewarded*REF_REFERRER_REWARD_DAYS} days)${pending?` · ${pending} waiting to go live`:""}`}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


// Header/toolbar shortcuts: (1) send the customer booking link, (2) invite another workshop.
// Self-contained so the desktop header strip (App.jsx) and the mobile jobs toolbar share one copy.
export function WsShareButtons({t,wsId,wsRole="main",wsProfile,onTokenSaved,className="",style={},compact=false}){
  const [open,setOpen]=useState(null); // null | "booking" | "invite"
  const [token,setToken]=useState(wsProfile?.booking_token||"");
  const [phone,setPhone]=useState("");
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const [wxLang,setWxLang]=useState("zh"); // WeChat message language
  const [wxCopied,setWxCopied]=useState("");
  useEffect(()=>{ if(wsProfile?.booking_token) setToken(wsProfile.booking_token); },[wsProfile?.booking_token]);
  if(!wsId) return null;
  const bookingUrl=token?`${window.location.origin}${window.location.pathname}?wsbooking=${token}`:"";
  const bookingText=`Hi! Book your car service with ${wsProfile?.name||"us"} online — scan your licence disc to get started:
${bookingUrl}`;
  const copy=async(txt)=>{ try{ await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(()=>setCopied(false),1800); }catch{/* clipboard blocked */} };
  // WeChat has no "send to this person" link and no auto-reply on personal accounts, so: copy the text, open WeChat, paste.
  const shopLabel=wsProfile?.name||"";
  const wxMessage=wxLang==="zh"
    ?`您好！欢迎预约${shopLabel||"我们的修车厂"}。点击链接，扫描车辆牌照盘即可在线预约维修时间，无需电话：
${bookingUrl}`
    :`Hi! Book your car service with ${shopLabel||"us"} online — scan your licence disc to get started:
${bookingUrl}`;
  const wxMoments=wxLang==="zh"
    ?`🔧 ${shopLabel||"修车厂"} 在线预约上线啦！保养、维修扫码即可预约，不用打电话 👇
${bookingUrl}`
    :`🔧 Online booking is live at ${shopLabel||"our workshop"}! Scan and book your service — no phone call needed 👇
${bookingUrl}`;
  // one language at a time — labels follow the 中文/English switch
  const WL=wxLang==="zh"
    ?{title:"💬 微信",copy:"📋 复制消息",copied:"✅ 已复制",open:"↗ 打开微信",moments:"🌅 朋友圈文案",save:"💾 保存二维码",qr:"二维码 · 客户扫码即可预约。保存图片后发到微信聊天、群或朋友圈。"}
    :{title:"💬 WeChat",copy:"📋 Copy message",copied:"✅ Copied",open:"↗ Open WeChat",moments:"🌅 Moments post",save:"💾 Save QR",qr:"QR code — customers scan to book. Save the image and send it in WeChat chats, groups or Moments."};
  const wxCopy=async(key,txt)=>{ try{ await navigator.clipboard.writeText(txt); setWxCopied(key); setTimeout(()=>setWxCopied(""),1800); }catch{/* clipboard blocked */} };
  const qrUrl=`https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=12&data=${encodeURIComponent(bookingUrl)}&format=png`;
  const saveQr=async()=>{
    try{
      const blob=await (await fetch(qrUrl)).blob();
      const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="booking-qr.png"; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),2000);
    }catch{ window.open(qrUrl,"_blank"); } // blocked → open the image so it can be long-pressed / saved manually
  };
  const openBooking=async()=>{
    setOpen("booking");
    if(token) return;
    setBusy(true);
    try{
      const tok=await ensureBookingToken(wsId);
      setToken(tok); onTokenSaved&&onTokenSaved(tok);
    }catch{
      setOpen(null);
      alert("❌ Save failed — run this SQL in Supabase first:\n\nALTER TABLE workshop_profiles ADD COLUMN IF NOT EXISTS booking_token text;\n\nThen try again.");
    }
    setBusy(false);
  };
  const btn={fontSize:13,padding:"7px 14px",flexShrink:0,...style};
  // compact (mobile): one joined pill of two icon-only buttons — calendar = booking link, person+ = invite workshop
  const ico={width:20,height:20,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round"};
  const cbtn={width:38,height:40,display:"flex",alignItems:"center",justifyContent:"center",background:"transparent",border:"none",cursor:"pointer",padding:0};
  return(<>
    {compact?(
      <div className={className} style={{display:"inline-flex",flexShrink:0,border:"1px solid var(--border)",borderRadius:8,overflow:"hidden",background:"var(--surface2)"}}>
        <button type="button" title={t?.sendBookingLinkHint||"Send booking link to a customer"} aria-label={t?.sendBookingLinkHint||"Send booking link to a customer"} style={{...cbtn,color:"#25D366"}} onClick={openBooking}>
          <svg {...ico}><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/><path d="M9 16l2 2 4-4"/></svg>
        </button>
        {wsRole==="main"&&(
          <button type="button" title={t?.inviteWorkshopHint||"Invite another workshop"} aria-label={t?.inviteWorkshopHint||"Invite another workshop"} style={{...cbtn,color:"var(--accent)",borderLeft:"1px solid var(--border)"}} onClick={()=>setOpen("invite")}>
            <svg {...ico}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>
          </button>
        )}
      </div>
    ):(<>
      <button className={`btn btn-ghost ${className}`} style={{...btn,border:"1px solid rgba(37,211,102,.45)",color:"#25D366"}} onClick={openBooking}>📲 {t?.sendBookingLink||"Send Booking Link"}</button>
      {wsRole==="main"&&<button className={`btn btn-ghost ${className}`} style={{...btn,border:"1px solid rgba(255,122,46,.45)",color:"var(--accent)"}} onClick={()=>setOpen("invite")}>🤝 {t?.inviteWorkshop||"Invite Workshop"}</button>}
    </>)}
    {open==="booking"&&(
      <Overlay onClose={()=>setOpen(null)}>
        <MHead title="📲 Send Booking Link" sub="Customer scans their licence disc and picks a date — no calling back and forth." onClose={()=>setOpen(null)}/>
        {busy||!token?<div style={{padding:20,textAlign:"center",color:"var(--text3)"}}>Creating your link…</div>:(<>
          <FD>
            <FL label="Customer WhatsApp number (optional)"/>
            <input className="inp" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="e.g. 0821234567 — leave empty to pick a contact in WhatsApp"/>
          </FD>
          <FD>
            <FL label="Booking link"/>
            <code style={{display:"block",fontSize:11,background:"var(--surface2)",padding:"8px 10px",borderRadius:6,wordBreak:"break-all",color:"var(--blue)",fontFamily:"DM Mono,monospace"}}>{bookingUrl}</code>
          </FD>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <a href={waLink(phone,bookingText)} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none",flex:1}}>
              <button className="btn" style={{width:"100%",background:"#25D366",color:"#fff",border:"none",fontWeight:700}}>💬 Send via WhatsApp</button>
            </a>
            <button className="btn btn-ghost" onClick={()=>copy(bookingUrl)}>{copied?"✅ Copied":"📋 Copy link"}</button>
            {navigator.share&&<button className="btn btn-ghost" onClick={()=>navigator.share({title:"Book your car service",text:bookingText,url:bookingUrl}).catch(()=>{})}>📤 Share</button>}
          </div>

          {/* ── WeChat tools (WS Settings → Shop → WeChat tools) ── */}
          {wsProfile?.wechat_tools&&(
          <div style={{marginTop:16,paddingTop:14,borderTop:"1px solid var(--border)"}}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
              <div style={{fontWeight:700,fontSize:13,color:"#07C160"}}>{WL.title}</div>
              <div style={{marginLeft:"auto",display:"flex",gap:4}}>
                {[["zh","中文"],["en","English"]].map(([v,lb])=>(
                  <button key={v} className={`btn btn-xs ${wxLang===v?"btn-primary":"btn-ghost"}`} onClick={()=>setWxLang(v)}>{lb}</button>
                ))}
              </div>
            </div>
            <div style={{fontSize:12,background:"var(--surface2)",borderRadius:8,padding:"8px 10px",whiteSpace:"pre-wrap",wordBreak:"break-all",color:"var(--text2)",marginBottom:8}}>{wxMessage}</div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>
              <button className="btn" style={{background:"#07C160",color:"#fff",border:"none",fontWeight:700}} onClick={()=>wxCopy("msg",wxMessage)}>{wxCopied==="msg"?WL.copied:WL.copy}</button>
              <a href="weixin://" style={{textDecoration:"none"}}><button className="btn btn-ghost" style={{color:"#07C160",borderColor:"rgba(7,193,96,.5)"}}>{WL.open}</button></a>
              <button className="btn btn-ghost" onClick={()=>wxCopy("moments",wxMoments)}>{wxCopied==="moments"?WL.copied:WL.moments}</button>
            </div>
            <div style={{display:"flex",gap:14,alignItems:"center",flexWrap:"wrap"}}>
              <img src={qrUrl} width={130} height={130} alt="Booking QR" style={{background:"#fff",borderRadius:8,border:"1px solid var(--border)",flexShrink:0}}/>
              <div style={{flex:1,minWidth:180}}>
                <div style={{fontSize:12,color:"var(--text3)",marginBottom:8,lineHeight:1.6}}>{WL.qr}</div>
                <button className="btn btn-ghost" onClick={saveQr}>{WL.save}</button>
              </div>
            </div>
          </div>
          )}
        </>)}
      </Overlay>
    )}
    {open==="invite"&&(
      <Overlay onClose={()=>setOpen(null)}>
        <MHead title="🤝 Invite Another Workshop" onClose={()=>setOpen(null)}/>
        <RefInviteCard wsId={wsId}/>
      </Overlay>
    )}
  </>);
}
