// Our photo of the part on the supplier pages; tap to enlarge. Renders nothing when there is no usable photo.
import { useState } from "react";
import { toFullUrl } from "../lib/helpers.js";
import { ImgLightbox } from "./shared.jsx";

export function PartPhoto({ url, name }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = url ? toFullUrl(url) : null;
  if (!src || failed) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Enlarge photo of ${name || "part"}`}
        style={{ display: "block", width: "100%", padding: 0, marginBottom: 14, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden", cursor: "zoom-in" }}>
        <img src={src} alt={name || "Part photo"} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)}
          style={{ width: "100%", height: 200, objectFit: "contain", display: "block" }} />
      </button>
      <div style={{ fontSize: 12, color: "var(--text3)", margin: "-8px 0 14px", textAlign: "center" }}>Tap photo to enlarge</div>
      {open && <ImgLightbox url={src} onClose={() => setOpen(false)} />}
    </>
  );
}
