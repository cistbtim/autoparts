import { useCallback, useEffect, useMemo, useState } from "react";
import { FL, MHead, Overlay } from "../shared.jsx";
import { waLink } from "../../lib/helpers.js";
import { tk } from "../../lib/i18n.js";
import { openJobs } from "../../lib/jobActivity.js";
import { stageLabelKey, stageOf } from "../../lib/jobStages.js";
import { useBackupPoll } from "../../lib/live.js";
import { PLATFORMS, SHOTS, askNow, currentVideo, loadVideos, pickCar, postedThisWeek, saveVideo, suggestCars, videoFacts, videoSettings } from "../../lib/shopVideo.js";
import { CarThumb } from "./CarThumb.jsx";
import { carPhotos } from "./wsUtil.js";

const box = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 14, marginBottom: 16 };
const small = { fontSize: 12, color: "var(--text2)" };
const row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 };
const check = { display: "flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 14, cursor: "pointer" };
const put = (key, values) => Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => v), tk(key));
const carName = (j) => [j.vehicle_make, j.vehicle_model].filter(Boolean).join(" ");
const lines = (s) => String(s || "").split("\n").map((l) => l.trim()).filter(Boolean).join(" · ");

// Owner settings: on or off, how many a week, from which day, and the usual platforms
export function VideoFields({ value, onChange }) {
  const v = videoSettings(value), save = (patch) => onChange({ ...v, ...patch });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12, borderRadius: 8, border: "1px solid var(--border)" }}>
      <label style={check}><input type="checkbox" checked={v.on} onChange={(e) => save({ on: e.target.checked })} style={{ width: 20, height: 20 }} /><b>🎥 {tk("svOn")}</b></label>
      {v.on && <>
        <div style={{ ...row, gap: 12 }}>
          <label style={small}>{tk("svPerWeek")}<select className="inp" value={v.per_week} onChange={(e) => save({ per_week: +e.target.value })} style={{ marginTop: 4 }}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n}>{n}</option>)}</select></label>
          <label style={small}>{tk("svDay")}<select className="inp" value={v.day} onChange={(e) => save({ day: +e.target.value })} style={{ marginTop: 4 }}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{tk(`svDay${n}`)}</option>)}</select></label>
        </div>
        <div><FL label={tk("svPlatforms")} /><Platforms value={v.platforms} onChange={(platforms) => save({ platforms })} /></div>
      </>}
    </div>
  );
}

function Platforms({ value, onChange }) {
  return <div style={{ display: "flex", flexWrap: "wrap", columnGap: 16 }}>{PLATFORMS.map((p) => (
    <label key={p} style={check}><input type="checkbox" checked={value.includes(p)} onChange={(e) => onChange(e.target.checked ? [...value, p] : value.filter((x) => x !== p))} style={{ width: 20, height: 20 }} />{p}</label>
  ))}</div>;
}

const consentText = (lang, job, shop) => {
  const name = (job.customer_name || "").trim(), car = carName(job);
  return lang === "zh"
    ? `${name ? `${name}您好！` : "您好！"}我们想把您这台 ${car} 的维修过程拍成一支短影片，发在我们的社交平台上。不会拍到车牌、您的名字和价钱。您同意吗？不同意也完全没关系。${shop ? `\n— ${shop}` : ""}`
    : `Hi ${name.split(" ")[0] || "there"}, may we film part of the repair on your ${car} for a short video on our social media? Your number plate, name and price will not be shown. It is completely fine to say no.${shop ? ` — ${shop}` : ""}`;
};

function AskConsent({ job, shop, profile }) {
  const [lang, setLang] = useState(/[㐀-鿿]/.test(job.customer_name || "") ? "zh" : "en");
  const [text, setText] = useState(() => consentText(lang, job, shop));
  const [note, setNote] = useState("");
  const swap = (l) => { setLang(l); setText(consentText(l, job, shop)); };
  const copy = async () => { try { await navigator.clipboard.writeText(text); setNote(tk("svCopied")); } catch { setNote(tk("svCopyFail")); } };
  return (
    <div>
      <div style={{ ...row, marginBottom: 6 }}>{[["en", "English"], ["zh", "中文"]].map(([l, name]) => <button key={l} type="button" className="btn btn-ghost btn-sm" aria-pressed={lang === l} style={lang === l ? { borderColor: "var(--accent)", color: "var(--accent)" } : undefined} onClick={() => swap(l)}>{name}</button>)}</div>
      <textarea className="inp" rows={5} aria-label={tk("svAskTitle")} value={text} onChange={(e) => setText(e.target.value)} style={{ width: "100%", fontSize: 14, resize: "vertical" }} />
      <div style={{ ...row, marginTop: 8 }}>
        {job.customer_phone ? <a className="btn btn-ghost" href={waLink(job.customer_phone, text, profile?.whatsapp_country_code)} target="_blank" rel="noopener noreferrer">💬 WhatsApp</a> : <span style={small}>{tk("svNoPhone")}</span>}
        <button type="button" className="btn btn-ghost" onClick={copy}>{tk("svCopy")}</button>
        {note && <span role="status" style={small}>{note}</span>}
      </div>
    </div>
  );
}

const question = (f) => [tk("svaIntro"), "", put("svaCar", { v: f.car || "-" }), put("svaProblem", { v: lines(f.problem) || "-" }), put("svaWork", { v: f.work.join(", ") || "-" }), "", tk("svaAsk")].join("\n");

// The text: copy the question into Gemini or ChatGPT, put the answer back here, the owner looks, then it is posted
function VideoText({ job, items, video, isOwner, busy, onSave }) {
  const [ask, setAsk] = useState(() => question(videoFacts(job, items)));
  const [text, setText] = useState(video.post_text || "");
  const [note, setNote] = useState("");
  const copy = async (what, done) => { try { await navigator.clipboard.writeText(what); setNote(done); } catch { setNote(tk("svCopyFail")); } };
  const go = async (url, ai) => { await copy(ask, put("mgCopied", { ai })); window.open(url, "_blank", "noopener"); };
  const changed = text.trim() !== (video.post_text || "").trim();
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <FL label={tk("svAskAi")} />
        <p style={{ ...small, margin: "2px 0 6px" }}>{tk("svAskAiHint")}</p>
        <textarea className="inp" rows={8} aria-label={tk("svAskAi")} value={ask} onChange={(e) => setAsk(e.target.value)} style={{ width: "100%", fontSize: 13, lineHeight: 1.5, resize: "vertical" }} />
        <div style={{ ...row, marginTop: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={() => go("https://gemini.google.com/app", "Gemini")}>{put("mgAsk", { ai: "Gemini" })}</button>
          <button type="button" className="btn btn-ghost" onClick={() => go("https://chatgpt.com/", "ChatGPT")}>{put("mgAsk", { ai: "ChatGPT" })}</button>
        </div>
      </div>
      <div>
        <FL label={tk("svText")} />
        <textarea className="inp" rows={8} aria-label={tk("svText")} placeholder={tk("svTextHint")} value={text} onChange={(e) => setText(e.target.value)} style={{ width: "100%", fontSize: 14, lineHeight: 1.5, resize: "vertical" }} />
        <div style={{ ...row, marginTop: 8 }}>
          {/* Changed after the owner looked: the owner looks again */}
          <button type="button" className="btn btn-primary" disabled={busy || !changed || !text.trim()} onClick={async () => { if (await onSave({ post_text: text.trim(), approved_at: isOwner ? new Date().toISOString() : null })) setNote(tk("svSaved")); }}>{tk("cdSave")}</button>
          <button type="button" className="btn btn-ghost" disabled={!text.trim()} onClick={() => copy(text, tk("svCopied"))}>{tk("svCopy")}</button>
          {isOwner && video.post_text && !changed && !video.approved_at && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onSave({ approved_at: new Date().toISOString() })}>{tk("svApprove")}</button>}
        </div>
      </div>
      {note && <p role="status" style={{ fontSize: 13, fontWeight: 600 }}>{note}</p>}
    </div>
  );
}

function Posted({ settings, today, busy, onSave }) {
  const [platforms, setPlatforms] = useState(settings.platforms), [link, setLink] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ posted_on: today, platforms, link: link.trim() || null }); }}>
      <FL label={tk("svWhere")} /><Platforms value={platforms} onChange={setPlatforms} />
      <FL label={tk("svLink")} /><input className="inp" type="url" placeholder="https://" aria-label={tk("svLink")} value={link} onChange={(e) => setLink(e.target.value)} />
      <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy || !platforms.length}>{tk("svPosted")}</button>
    </form>
  );
}

const stepOf = (v) => (v.consent !== "yes" ? "ask" : SHOTS.some((s) => !v.shots?.[s]) ? "film" : !v.post_text ? "text" : !v.approved_at ? "look" : "post");

// Start page of the owner and the office: only the next step of this week's video
export function VideoWeek({ wsId, me, isOwner, jobs, jobItems, invoices, wsVehicles, profile, today, wsLocked, onOpenJob }) {
  const [videos, setVideos] = useState(null);
  const [open, setOpen] = useState(""); // pick | ask | text | post
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const settings = videoSettings(profile?.video_settings), on = !!profile && "video_settings" in profile && settings.on; // the column comes with the SQL
  const reload = useCallback(async () => { const r = await loadVideos(`workshop_id=eq.${encodeURIComponent(wsId)}&select=*&order=picked_at.desc`).catch(() => null); if (r) setVideos(r); }, [wsId]);
  useEffect(() => { if (on) reload(); }, [on, reload]);
  useBackupPoll(reload, 120000, { on });

  const cur = useMemo(() => (videos ? currentVideo(videos, jobs) : null), [videos, jobs]);
  const list = useMemo(() => (videos && open === "pick" ? suggestCars({ jobs, invoices, jobItems, videos, today }) : []), [videos, open, jobs, invoices, jobItems, today]);
  if (!on || !videos || !jobs.length) return null;
  const posted = postedThisWeek(videos, today);
  if (!cur && !askNow(settings, videos, today)) return posted ? <section style={{ ...box, padding: "10px 14px", fontSize: 13 }} aria-label={tk("svTitle")}>🎥 {put("svDone", { n: posted })}</section> : null;

  const run = async (work) => { setBusy(true); setError(""); try { await work(); await reload(); return true; } catch (e) { setError(`${tk("svFail")} ${e.message || ""}`); return false; } finally { setBusy(false); } };
  const save = (patch) => run(() => saveVideo(cur.id, patch));
  const pick = async (job) => { if (await run(() => pickCar({ wsId, jobId: job.id, by: me?.name || "" }))) setOpen("ask"); };
  const job = cur && jobs.find((j) => j.id === cur.job_id), step = cur ? stepOf(cur) : "pick";
  const left = cur ? SHOTS.filter((s) => !cur.shots?.[s]) : [];
  const photo = (j) => carPhotos(wsVehicles.find((v) => v.id === j.workshop_vehicle_id))[0];
  const close = () => { setOpen(""); setAll(false); setError(""); };
  const problem = error && <p role="alert" style={{ fontSize: 13, color: "var(--red)", margin: "8px 0" }}>{error}</p>;
  const main = { pick: ["pick", "svPick"], ask: ["ask", "svAskTitle"], text: ["text", "svMakeText"], look: ["text", isOwner ? "svLook" : "svSeeText"], post: ["post", "svPosted"] }[step];

  const used = new Set(videos.filter((v) => v.consent === "no" || v.posted_on).map((v) => v.job_id)), listed = new Set(list.slice(0, 3).map((r) => r.job.id));
  const others = all ? openJobs(jobs, invoices).filter((j) => !used.has(j.id) && !listed.has(j.id) && !j.declined_at && stageOf(j) !== "done") : [];
  const carRow = (j, why) => (
    <div key={j.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: "1px solid var(--border)" }}>
      <CarThumb url={photo(j)} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 14 }}>{j.vehicle_reg || j.id}</b><span style={small}> · {carName(j)}</span>
        <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", ...small, overflowWrap: "anywhere" }}>{lines(j.complaint)}</span>
        <span style={{ display: "block", ...small, fontWeight: 600 }}>{why}</span>
      </span>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => pick(j)}>{tk("svChoose")}</button>
    </div>
  );

  return (
    <section style={box} aria-label={tk("svTitle")}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {job && <CarThumb url={photo(job)} />}
        <div style={{ flex: "1 1 180px", minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text2)" }}>🎥 {tk("svTitle")}</span>
          {job && <button type="button" onClick={() => onOpenJob(job)} style={{ padding: 0, minHeight: 28, border: "none", background: "none", font: "inherit", fontSize: 14, fontWeight: 700, color: "var(--text)", cursor: "pointer", textAlign: "left" }}>{job.vehicle_reg || job.id} · {carName(job)} ›</button>}
          <span style={{ display: "block", fontSize: 13 }}>{step === "film" ? put("svsFilm", { list: left.map((s) => tk(`svShot_${s}`)).join(" · ") }) : tk(`svs_${step}${step === "look" && isOwner ? "Me" : ""}`)}</span>
        </div>
        {!wsLocked && <div style={row}>
          {main && !(step === "look" && !isOwner) && <button type="button" className="btn btn-primary" onClick={() => setOpen(main[0])}>{tk(main[1])}</button>}
          {cur?.post_text && (step === "post" || (step === "look" && !isOwner)) && <button type="button" className="btn btn-ghost" onClick={() => setOpen("text")}>{tk("svSeeText")}</button>}
          {cur && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (window.confirm(tk("svDropAsk"))) save({ dropped_at: new Date().toISOString() }); }}>{tk("svDrop")}</button>}
        </div>}
      </div>
      {!open && problem}

      {open === "pick" && (
        <Overlay onClose={close} maxWidth={560}>
          <MHead title={`🎥 ${tk("svPick")}`} sub={tk("svPickHint")} onClose={close} />
          {problem}
          {list.slice(0, 3).map((r) => carRow(r.job, [tk(stageLabelKey(stageOf(r.job), true)), r.topic && tk(`svt_${r.topic}`), r.parts && tk("svNewPart"), r.again && tk("svAgain")].filter(Boolean).join(" · ")))}
          {!list.length && <p style={{ ...small, padding: "12px 0" }}>{tk("svNone")}</p>}
          {all ? others.map((j) => carRow(j, tk(stageLabelKey(stageOf(j), true)))) : <button type="button" className="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => setAll(true)}>{tk("svOther")}</button>}
        </Overlay>
      )}
      {open === "ask" && job && (
        <Overlay onClose={close} maxWidth={520}>
          <MHead title={tk("svAskTitle")} sub={`${job.vehicle_reg || job.id} · ${job.customer_name || ""}`} onClose={close} />
          <AskConsent key={job.id} job={job} shop={profile?.name} profile={profile} />
          <p style={{ fontSize: 14, fontWeight: 700, margin: "16px 0 8px" }}>{tk("svAnswer")}</p>
          <div style={row}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={async () => { if (await save({ consent: "yes", consent_at: new Date().toISOString() })) close(); }}>{tk("svYes")}</button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={async () => { if (await save({ consent: "no", consent_at: new Date().toISOString() })) setOpen("pick"); }}>{tk("svNo")}</button>
          </div>
          {problem}
        </Overlay>
      )}
      {open === "text" && job && (
        <Overlay onClose={close} maxWidth={620}>
          <MHead title={tk("svMakeText")} sub={`${job.vehicle_reg || job.id} · ${carName(job)}`} onClose={close} />
          <VideoText key={cur.id} job={job} items={jobItems.filter((i) => i.job_id === job.id)} video={cur} isOwner={isOwner} busy={busy} onSave={save} />
          {problem}
        </Overlay>
      )}
      {open === "post" && job && (
        <Overlay onClose={close} maxWidth={480}>
          <MHead title={tk("svPosted")} sub={`${job.vehicle_reg || job.id} · ${carName(job)}`} onClose={close} />
          <Posted settings={settings} today={today} busy={busy} onSave={async (p) => { if (await save(p)) close(); }} />
          {problem}
        </Overlay>
      )}
    </section>
  );
}

// On the job: the three clips to film, once the customer agreed
export function VideoShots({ job, profile, wsLocked }) {
  const [video, setVideo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const on = !!profile && "video_settings" in profile && videoSettings(profile.video_settings).on;
  const load = useCallback(() => loadVideos(`job_id=eq.${encodeURIComponent(job.id)}&select=*`).then((r) => r?.[0] || null), [job.id]);
  useEffect(() => { if (!on) return undefined; let live = true; load().then((v) => { if (live) setVideo(v); }).catch(() => {}); return () => { live = false; }; }, [on, load]);
  if (!on || !video || video.consent !== "yes" || video.dropped_at || video.posted_on || job.is_cancelled || job.declined_at) return null;
  const tick = async (s, done) => {
    setBusy(true); setError("");
    try {
      const now = await load(), shots = { ...(now?.shots || {}) }; // somebody else may have ticked one meanwhile
      if (done) shots[s] = new Date().toISOString(); else delete shots[s];
      setVideo(await saveVideo(video.id, { shots }));
    } catch (e) { setError(`${tk("svFail")} ${e.message || ""}`); } finally { setBusy(false); }
  };
  return (
    <section style={{ ...box, marginTop: 12 }} aria-label={tk("svFilm")}>
      <b style={{ fontSize: 15 }}>🎥 {tk("svFilm")}</b>
      <p style={{ ...small, margin: "2px 0 6px" }}>{tk("svFilmHint")}</p>
      {SHOTS.map((s, n) => (
        <label key={s} style={{ ...check, minHeight: 52, borderTop: "1px solid var(--border)" }}>
          <input type="checkbox" checked={!!video.shots?.[s]} disabled={busy || wsLocked} onChange={(e) => tick(s, e.target.checked)} style={{ width: 24, height: 24, flexShrink: 0 }} />
          <span><b>{n + 1}. {tk(`svShot_${s}`)}</b><span style={{ display: "block", ...small }}>{tk(`svShotHint_${s}`)}</span></span>
        </label>
      ))}
      <p style={{ fontSize: 13, fontWeight: 700, marginTop: 8 }}>⚠️ {tk("svPrivacy")}</p>
      {error && <p role="alert" style={{ fontSize: 13, color: "var(--red)" }}>{error}</p>}
    </section>
  );
}

// Mechanic's start page: which car still needs filming
export function VideoToFilm({ wsId, jobs, profile, onOpenJob }) {
  const [videos, setVideos] = useState([]);
  const on = !!profile && "video_settings" in profile && videoSettings(profile.video_settings).on;
  const reload = useCallback(async () => { const r = await loadVideos(`workshop_id=eq.${encodeURIComponent(wsId)}&posted_on=is.null&dropped_at=is.null&consent=eq.yes&select=*`).catch(() => null); if (r) setVideos(r); }, [wsId]);
  useEffect(() => { if (on) reload(); }, [on, reload]);
  useBackupPoll(reload, 120000, { on });
  const cur = on ? currentVideo(videos, jobs) : null, job = cur && jobs.find((j) => j.id === cur.job_id), left = cur ? SHOTS.filter((s) => !cur.shots?.[s]) : [];
  if (!job || !left.length) return null;
  return (
    <button type="button" onClick={() => onOpenJob(job)} style={{ ...box, width: "100%", minHeight: 54, textAlign: "left", fontFamily: "inherit", color: "var(--text)", cursor: "pointer" }}>
      <b style={{ display: "block", fontSize: 14 }}>🎥 {tk("svFilm")}: {job.vehicle_reg || job.id} · {carName(job)} ›</b>
      <span style={small}>{put("svsFilm", { list: left.map((s) => tk(`svShot_${s}`)).join(" · ") })}</span>
    </button>
  );
}
