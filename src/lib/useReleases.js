import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";

export const RELEASES = "ws_job_releases";

// Jobs the owner let through without the customer's agreement or deposit
export function useReleases(wsId, on) {
  const [rows, setRows] = useState([]);
  const reload = useCallback(async () => {
    if (!wsId || !on) return;
    const res = await api.getFirst(RELEASES, `workshop_id=eq.${encodeURIComponent(wsId)}&order=created_at.desc`, 1000).catch(() => null);
    if (Array.isArray(res)) setRows(res);
  }, [wsId, on]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { const id = setInterval(() => { if (!document.hidden) reload(); }, 60000); return () => clearInterval(id); }, [reload]);
  return [rows, reload];
}
