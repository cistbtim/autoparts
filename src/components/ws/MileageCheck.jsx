import { useRef, useState } from "react";
import { confirmMileage, jobKmProblem } from "../../lib/mileage.js";
import { MileageModal } from "./MileageModal.jsx";

// const [needKm, kmModal] = useMileageCheck({ jobs, locked, onSaveJob });
// needKm(job, "quote", (job) => …) runs the step at once when the mileage looks real, otherwise asks first.
// Use the job passed to the step: it carries the new mileage.
export function useMileageCheck({ jobs, locked, onSaveJob }) {
  const [ask, setAsk] = useState(null); // {job, what, next}
  const skipped = useRef(new Set()); // jobs skipped while this screen is open; an invoice always asks again
  const need = (job, what, next) => {
    if (!job || locked || (what !== "invoice" && skipped.current.has(job.id)) || !jobKmProblem(job, jobs)) { next(job); return; }
    setAsk({ job, what, next });
  };
  const modal = ask && (
    <MileageModal key={ask.job.id} job={ask.job} jobs={jobs} what={ask.what}
      onSave={async (km, confirmed) => {
        const saved = { ...ask.job, mileage: km };
        const res = await onSaveJob(saved);
        if (res === undefined) throw new Error("the mileage was not saved, please try again");
        if (confirmed) confirmMileage(ask.job.id, km);
        setAsk(null); ask.next(saved);
      }}
      onSkip={() => { skipped.current.add(ask.job.id); setAsk(null); ask.next(ask.job); }}
      onClose={() => setAsk(null)} />
  );
  return [need, modal];
}
