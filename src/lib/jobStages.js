// Workshop job stages (docs/ws_job_stages.sql). The database keeps `stage` and the older `status`
// in step with each other and writes the time log, so this file only describes the stages.
export const STAGES = [
  { key: "to_check",       status: "Pending",     owner: "tech",      color: "#a78bfa" },
  { key: "checking",       status: "Checkup",     owner: "tech",      color: "#38bdf8" },
  { key: "sourcing",       status: "Quoting",     owner: "estimator", color: "#818cf8" },
  { key: "to_quote",       status: "Quoting",     owner: "estimator", color: "#c084fc" },
  { key: "await_customer", status: "Quoting",     owner: "estimator", color: "#f472b6" },
  { key: "parts",          status: "Ordered",     owner: "estimator", color: "#fb923c" },
  { key: "repair",         status: "In Progress", owner: "mechanic",  color: "#fbbf24" },
  { key: "done",           status: "Done",        owner: "estimator", color: "#34d399" },
];
const idx = (key) => STAGES.findIndex((s) => s.key === key);
export const stageDef = (key) => STAGES[idx(key)] || STAGES[0];

// Stages a plain mechanic login may choose by hand
export const MECHANIC_STAGES = ["to_check", "checking", "repair"];

// False on a database where the stages SQL has not been run yet: the app then works with `status` only.
export const hasStages = (job) => !!job && "stage" in job;

const FROM_STATUS = { Checkup: "checking", Quoting: "sourcing", Ordered: "parts", "In Progress": "repair", Done: "done", Delivered: "done" };
export const stageOf = (job) => job?.stage || FROM_STATUS[job?.status] || "to_check";

// Automatic moves only go forward. One exception: asking another supplier while the quotation
// is being prepared means the car is waiting for prices again.
export const canAutoMove = (from, to) => idx(to) > idx(from) || (from === "to_quote" && to === "sourcing");

export const isFullFlow = (profile) => profile?.workflow_mode === "full";

// The simple version leaves out the check and parts steps, unless this job really is or was there.
const LITE = ["to_check", "sourcing", "to_quote", "await_customer", "repair", "done"];
export const visibleStages = (full, used = []) => STAGES.filter((s) => full || LITE.includes(s.key) || used.includes(s.key));

export const stageLabelKey = (key, full) => (key === "to_check" && !full ? "stgNewJob" : `stg_${key}`);

export function fmtStay(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

// Kind of work a new timer starts with. In the simple workflow everything counts as repair;
// in the full one a car that is still being checked starts as a check.
// After the customer declined, the only work left is putting the old parts back.
export const defaultKind = (full, stage, job) => (full && job?.declined_at ? "refit" : full && ["to_check", "checking"].includes(stage) ? "check" : "repair");

// "Found more work" sent a car in repair back for prices (docs/ws_phase3b.sql). Until the new quotation is agreed,
// the work already agreed goes on, so starting a repair timer must not move the car past the quotation.
const QUOTING = ["sourcing", "to_quote", "await_customer"];
export const quotingMore = (job) => !!job?.found_more_at && QUOTING.includes(stageOf(job));
export const agreedSince = (job, quotes) => (quotes || []).some((q) => q.job_id === job.id && new Date(q.created_at) > new Date(job.found_more_at)
  && q.confirm_status !== "declined" && (q.confirm_status === "confirmed" || ["accepted", "converted"].includes(q.status)));
