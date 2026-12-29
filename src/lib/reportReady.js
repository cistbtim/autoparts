import { localDay, readyReports, reportTimes } from "./reports.js";

// Opening a report from the "ready" line: the page it is on is mounted again on every tab change, so the wish is kept here.
let wanted = null;
export const takeWanted = () => { const w = wanted; wanted = null; return w; };
export function wantReport(kind, day) { wanted = { kind, day }; window.dispatchEvent(new Event("ws-report")); }

// Which reports the owner has already opened or put away, on this device
const key = (wsId) => `ws_reports_seen_${wsId}`;
export const readSeen = (wsId) => { try { return JSON.parse(localStorage.getItem(key(wsId))) || {}; } catch { return {}; } };
export const saveSeen = (wsId, seen) => { try { localStorage.setItem(key(wsId), JSON.stringify(seen)); } catch { /* private window */ } };

// The same for the month: "goal" = why it is behind, "debt" = who still owes
let month = null;
export const takeMonthPage = () => { const m = month; month = null; return m; };
export function openMonthPage(wsId, kind) {
  saveSeen(wsId, { ...readSeen(wsId), [kind]: localDay(new Date()).slice(0, 7) });
  month = kind;
  window.dispatchEvent(new Event("ws-month"));
}

// From a tapped phone notice: the newest report of that kind, which then also leaves the "ready" line
export function openReadyReport(wsId, profile, kind) {
  const day = readyReports(reportTimes(profile))[kind];
  saveSeen(wsId, { ...readSeen(wsId), [kind]: day });
  wantReport(kind, day);
}
