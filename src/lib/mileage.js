// Finds a mileage that is missing or was only typed in to get past the job form (e.g. "12").
const MIN_REAL_KM = 1000;
const OK_KEY = "ws_km_ok"; // { jobId: km } — low readings someone confirmed as correct on this device

const plate = (v) => (v || "").replace(/\s/g, "").toUpperCase();
const okMap = () => { try { return JSON.parse(localStorage.getItem(OK_KEY) || "{}"); } catch { return {}; } };
export const confirmMileage = (jobId, km) => { try { localStorage.setItem(OK_KEY, JSON.stringify({ ...okMap(), [jobId]: km })); } catch { /* private mode: it will just ask again */ } };

// Highest believable reading from this car's earlier visits (0 = none)
export function lastKnownKm(job, jobs = []) {
  const reg = plate(job.vehicle_reg);
  return jobs
    .filter((j) => j.id !== job.id && String(j.date_in || "") <= String(job.date_in || "9999")
      && ((job.workshop_vehicle_id && j.workshop_vehicle_id === job.workshop_vehicle_id) || (reg && plate(j.vehicle_reg) === reg)))
    .reduce((max, j) => Math.max(max, +j.mileage || 0), 0);
}

// "" = looks fine, otherwise the reason to show
export function kmProblem(km, lastKm = 0) {
  if (!(+km > 0)) return "No mileage has been entered for this car.";
  if (+km < MIN_REAL_KM) return `${(+km).toLocaleString()} km looks too low.`;
  if (+km < lastKm) return `${(+km).toLocaleString()} km is less than at an earlier visit (${lastKm.toLocaleString()} km).`;
  return "";
}

export function jobKmProblem(job, jobs) {
  if (+job.mileage > 0 && okMap()[job.id] === +job.mileage) return "";
  return kmProblem(job.mileage, lastKnownKm(job, jobs));
}
