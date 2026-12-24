import { api } from "./api.js";
import { makeId } from "./helpers.js";

export const JOB_MSG_TABLE = "workshop_job_messages";

// Saves one message about a job. to = reception | parts | owner | controller | mechanic | all,
// or "memo" for a note that stays on the job and notifies nobody.
export async function sendJobMessage({ wsId, jobId, me, to, body }) {
  const res = await api.insert(JOB_MSG_TABLE, {
    id: makeId("JM"), workshop_id: String(wsId || ""), job_id: jobId,
    from_name: me.name, from_role: me.role, to_role: to, body: body.trim(),
  });
  if (res && !Array.isArray(res) && (res.code || res.message)) throw new Error(res.message || "Could not save the message");
}
