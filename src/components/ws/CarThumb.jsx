import { DriveImg } from "../shared.jsx";

// Front photo of the car; the car icon stays visible when there is no photo or it cannot be loaded
export function CarThumb({ url, w = 72, h = 54 }) {
  return (
    <span style={{ position: "relative", flexShrink: 0, width: w, height: h, borderRadius: 8, overflow: "hidden", background: "var(--surface2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>
      <span aria-hidden="true" style={{ opacity: 0.4 }}>🚗</span>
      {url && <DriveImg key={url} url={url} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />}
    </span>
  );
}
