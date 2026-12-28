import { useEffect, useState } from "react";
import { MHead, Overlay } from "../shared.jsx";
import { tk } from "../../lib/i18n.js";
import { canInstall, canPush, install, isInstalled, isIos, pushKey, pushState, sendTest, turnOff, turnOn } from "../../lib/push.js";

const Steps = ({ keys }) => <ol style={{ margin: "0 0 12px", paddingLeft: 20, display: "grid", gap: 8, fontSize: 14 }}>{keys.map((k) => <li key={k}>{tk(k)}</li>)}</ol>;
const line = { fontSize: 14, marginBottom: 12 };

// Button on every workshop page: get a notice on this phone when it is your turn. Not shown where the server is not set up for it.
export function PushButton({ wsId, username, name, lang }) {
  const [key, setKey] = useState(null);
  const [state, setState] = useState(null); // on | off | denied
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [installable, setInstallable] = useState(canInstall);
  useEffect(() => {
    let live = true;
    pushKey().then(async (k) => {
      if (!live || !k) return;
      const s = canPush() ? await pushState({ wsId, username, name }, lang).catch(() => "off") : "off";
      if (live) { setKey(k); setState(s); }
    });
    return () => { live = false; };
  }, [wsId, username, name, lang]);
  useEffect(() => {
    const on = () => setInstallable(true);
    window.addEventListener("ws-can-install", on);
    return () => window.removeEventListener("ws-can-install", on);
  }, []);
  if (!key) return null;

  const run = async (work) => {
    setBusy(true); setNote("");
    try { await work(); } catch { setNote(tk("pnFail")); }
    setBusy(false);
  };
  const needsHome = isIos() && !isInstalled();
  const on = state === "on";
  return (
    <>
      <button type="button" className="btn btn-ghost" style={{ fontWeight: 700, fontSize: 13 }} onClick={() => { setNote(""); setOpen(true); if (canPush()) pushState({ wsId, username, name }, lang).then(setState).catch(() => {}); }}>{on ? "🔔" : "🔕"} {tk(on ? "pnIsOn" : "pnTurnOn")}</button>
      {open && (
        <Overlay onClose={() => setOpen(false)} maxWidth={460}>
          <MHead title={tk("pnTitle")} sub={tk("pnSub")} onClose={() => setOpen(false)} />
          {needsHome ? <><p style={line}>{tk("pnIosFirst")}</p><Steps keys={["pnIos1", "pnIos2", "pnIos3", "pnIos4"]} /></>
            : !canPush() ? <p style={line}>{tk(isIos() ? "pnIosOld" : "pnNoSupport")}</p>
              : state === "denied" ? <><p style={line}>{tk("pnDenied")}</p><Steps keys={isIos() ? ["pnDenIos1", "pnDenIos2"] : ["pnDen1", "pnDen2"]} /></>
                : on ? (
                  <>
                    <p style={line}>✅ {tk("pnOnFor").replace("{name}", () => name)}</p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(async () => setNote(tk((await sendTest(lang)) ? "pnTestSent" : "pnFail")))}>{tk("pnTest")}</button>
                      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(async () => { await turnOff(); setState("off"); })}>{tk("pnTurnOff")}</button>
                    </div>
                  </>
                ) : <button type="button" className="btn btn-primary" style={{ width: "100%", marginBottom: 12 }} disabled={busy} onClick={() => run(async () => setState(await turnOn({ wsId, username, name }, key, lang)))}>🔔 {tk("pnTurnOnHere")}</button>}
          {installable && !isInstalled() && <button type="button" className="btn btn-ghost" style={{ width: "100%", marginBottom: 12 }} onClick={async () => { setInstallable(false); await install(); }}>📲 {tk("pnInstall")}</button>}
          {note && <p role="status" style={{ ...line, fontWeight: 600 }}>{note}</p>}
          <p style={{ fontSize: 12, color: "var(--text2)" }}>{tk("pnHint")}</p>
        </Overlay>
      )}
    </>
  );
}
