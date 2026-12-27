import { api } from "./api.js";
import { makeId } from "./helpers.js";
import { tk } from "./i18n.js";

export const JOB_MSG_TABLE = "workshop_job_messages";

// Saves one message about a job. to = reception | parts | estimator | owner | controller | mechanic | all,
// or "memo" for a note that stays on the job and notifies nobody.
export async function sendJobMessage({ wsId, jobId, me, to, body }) {
  const res = await api.insert(JOB_MSG_TABLE, {
    id: makeId("JM"), workshop_id: String(wsId || ""), job_id: jobId,
    from_name: me.name, from_role: me.role, to_role: to, body: body.trim(),
  });
  if (res && !Array.isArray(res) && (res.code || res.message)) throw new Error(res.message || "Could not save the message");
}

// Which messages each login sees as meant for them
const FOR_ROLE = {
  main:       ["owner", "reception", "parts", "all"],
  manager:    ["reception", "parts", "estimator", "all"],
  estimator:  ["estimator", "reception", "parts", "all"],
  controller: ["controller", "all"],
  mechanic:   ["mechanic", "all"],
};
// Notices written by the database (docs/ws_phase2.sql). auto_key says which one, so it shows in the reader's language.
export const isAuto = (m) => m.from_role === "system";
export const messageText = (m) => (isAuto(m) && m.auto_key ? tk(`jmAuto_${m.auto_key}`) : m.body);
export const isForMe = (m, me) => ((FOR_ROLE[me.role] || ["all"]).includes(m.to_role)
  // The owner also sees what staff write to the estimator, but not every automatic notice
  || (me.role === "main" && m.to_role === "estimator" && !isAuto(m))) && !(m.from_name === me.name && m.from_role === me.role);
