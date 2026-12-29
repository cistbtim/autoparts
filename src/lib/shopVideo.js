// The weekly short video (full workflow): which car to film, what is still missing, and the text for the AI.
import { api } from "./api.js";
import { openJobs } from "./jobActivity.js";
import { stageOf } from "./jobStages.js";
import { addDays, mondayOf } from "./reports.js";

export const VIDEO_TABLE = "ws_job_videos";
export const SHOTS = ["problem", "cause", "fixed"]; // three clips of about 10 seconds
export const PLATFORMS = ["TikTok", "Instagram", "Facebook", "YouTube", "WeChat"];

const whole = (v, min, max, normal) => { const n = Math.round(+v); return n >= min && n <= max ? n : normal; };
export const videoSettings = (v) => ({ on: v?.on !== false, per_week: whole(v?.per_week, 1, 7, 1), day: whole(v?.day, 1, 6, 1), platforms: Array.isArray(v?.platforms) ? v.platforms : [] });

// What can be seen or heard makes the best video. First match wins.
const TOPICS = [
  ["noise", /nois|knock|squeak|rattl|grind|vibrat|异响|異響|怪声|怪聲|响声|響聲|抖/i],
  ["leak", /leak|漏/i],
  ["overheat", /overheat|over heat|radiator|coolant|thermostat|过热|過熱|高温|高溫|水温|水溫|水箱/i],
  ["brakes", /brake|disc pad|刹车|剎車|煞车|煞車/i],
  ["suspension", /suspension|shock|control arm|ball joint|bush|steering|悬挂|懸掛|避震|减震|減震|转向|轉向/i],
  ["body", /accident|bumper|dent|panel beat|headlight|碰撞|事故|保险杠|保險桿|大灯|大燈/i],
  ["engine", /engine(?!\s*(oil|flush|clean|wash))|misfire|smoke|turbo|timing|gearbox|clutch|发动机|發動機|引擎|冒烟|冒煙|变速箱|變速箱/i],
];
export const topicOf = (job, items = []) => {
  const text = [job.complaint, ...items.map((i) => i.description)].filter(Boolean).join(" \n");
  return TOPICS.find(([, re]) => re.test(text))?.[0] || "";
};

const dead = (job) => !job || job.is_cancelled || !!job.declined_at;
// The video being worked on now. A car that was cancelled or declined no longer counts.
export const currentVideo = (videos, jobs) => {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  return videos.filter((v) => !v.posted_on && !v.dropped_at && v.consent !== "no" && !dead(byId.get(v.job_id))).sort((a, b) => String(b.picked_at).localeCompare(String(a.picked_at)))[0] || null;
};
const ymd = (d) => String(d).slice(0, 10);
export const postedThisWeek = (videos, today) => { const from = mondayOf(today); return videos.filter((v) => v.posted_on && ymd(v.posted_on) >= from && ymd(v.posted_on) <= today).length; };
export const askNow = (settings, videos, today) => settings.on && postedThisWeek(videos, today) < settings.per_week && today >= addDays(mondayOf(today), settings.day - 1);

const isPart = (i) => i.type === "part" || !!i.part_sku;
// Cars that can still be filmed from the start: the old parts are still in. Best first, with the reasons.
export function suggestCars({ jobs, invoices, jobItems, videos, today }) {
  const used = new Set(videos.map((v) => v.job_id)), items = new Map();
  jobItems.forEach((i) => { if (!items.has(i.job_id)) items.set(i.job_id, []); items.get(i.job_id).push(i); });
  const byId = new Map(jobs.map((j) => [j.id, j])), since = addDays(today, -28);
  const recent = new Set(videos.filter((v) => v.posted_on && ymd(v.posted_on) >= since && byId.has(v.job_id)).map((v) => topicOf(byId.get(v.job_id), items.get(v.job_id))).filter(Boolean));
  const near = { parts: 3, await_customer: 1, to_quote: 1 }; // the closer to the repair, the surer the film gets finished
  return openJobs(jobs, invoices).filter((j) => !dead(j) && !j.is_problem && !used.has(j.id) && !["repair", "done"].includes(stageOf(j))).map((job) => {
    const mine = items.get(job.id) || [], topic = topicOf(job, mine), parts = mine.some(isPart), again = !!topic && recent.has(topic);
    return { job, topic, parts, again, score: (topic ? 4 : 0) + (parts ? 2 : 0) + (near[stageOf(job)] || 0) - (again ? 5 : 0) };
  }).sort((a, b) => b.score - a.score || String(b.job.date_in || "").localeCompare(String(a.job.date_in || "")));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Free text of a job without the customer, the registration number, phone numbers, long numbers and prices
export function cleanText(text, job) {
  let s = String(text || "");
  const plate = String(job.vehicle_reg || "").replace(/\s/g, "");
  if (plate.length > 2) s = s.replace(new RegExp([...plate].map(esc).join("\\s*"), "gi"), "");
  const name = String(job.customer_name || "").trim();
  [name, ...name.split(/\s+/)].filter((n) => n.length > 1).forEach((n) => { s = s.replace(new RegExp(/^[\w'-]+$/.test(n) ? `\\b${esc(n)}\\b` : esc(n), "gi"), ""); });
  s = s.replace(/\S+@\S+\.\S+/g, "").replace(/\+?\d(?:[\s().-]*\d){6,}/g, "").replace(/(?:\b(?:R|ZAR|USD|NT)|[$€£¥￥])\s*\d[\d ,.]*/g, "").replace(/(^|[\s:=])\d[\d,.]{2,}(?=\s|$)/g, "$1");
  return s.split("\n").map((l) => l.replace(/\s+/g, " ").replace(/^[\s\-–:,.;]+|[\s\-–:,;]+$/g, "")).filter(Boolean).join("\n");
}
export function videoFacts(job, items) {
  const car = [job.vehicle_year, job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ");
  const work = [...new Set(items.filter((i) => !i.is_check_fee).map((i) => cleanText(i.description, job)).filter(Boolean))].slice(0, 12);
  return { car, problem: cleanText(job.complaint, job), work };
}

const must = (r) => { if (!Array.isArray(r)) throw new Error(r?.message || "Save failed"); return r; };
// null = this database does not have the table yet
export const loadVideos = async (query) => { const r = await api.getFirst(VIDEO_TABLE, query, 200); return Array.isArray(r) ? r : null; };
export const saveVideo = async (id, patch) => { const r = must(await api.patch(VIDEO_TABLE, "id", id, patch)); if (!r.length) throw new Error("Not found"); return r[0]; };
export const pickCar = async ({ wsId, jobId, by }) => {
  const old = must(await api.getFirst(VIDEO_TABLE, `job_id=eq.${encodeURIComponent(jobId)}&select=*`, 1));
  if (old[0]) return saveVideo(old[0].id, { dropped_at: null, consent: old[0].consent === "yes" ? "yes" : "ask", picked_by: by, picked_at: new Date().toISOString() });
  return must(await api.insert(VIDEO_TABLE, { workshop_id: String(wsId), job_id: jobId, picked_by: by }))[0];
};
