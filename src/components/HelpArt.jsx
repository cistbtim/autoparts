// Small drawings for text-only Help Center guides. A tutorial step picks one with
// `art: "<key>"`. They are simplified sketches in the app's own colours, not
// screenshots of Google Drive, so they stay right when Google moves a button.

const box = { background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 8, padding: 12, marginTop: 10, fontSize: 13, color: "var(--text)", maxWidth: 420 };
const row = { display: "flex", alignItems: "center", gap: 8, minWidth: 0 };
const field = { flex: 1, minWidth: 0, background: "var(--surface)", border: "1px solid var(--border2)", borderRadius: 6, padding: "7px 10px", color: "var(--text2)", overflowWrap: "anywhere" };
const label = { fontSize: 11, fontWeight: 700, color: "var(--text3)", margin: "10px 0 4px" };

const Icon = ({ d, color = "var(--text2)" }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
    <path d={d} />
  </svg>
);
const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
const FILE = "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5";
const LOCK = "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3";
const LINK = "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2";
const CHECK = "M5 12.5l4.5 4.5L19 7.5";
const CROSS = "M6 6l12 12M18 6L6 18";

const ART = {
  folders: () => (
    <div style={box} role="img" aria-label="Customer documents holds a folder for the customer John Smith, which holds Personal documents and a folder for each of his two cars">
      <div style={{ ...row, fontWeight: 700 }}><Icon d={FOLDER} /> Customer documents</div>
      <div style={{ ...row, marginTop: 8, paddingLeft: 24 }}><Icon d={FOLDER} /> John Smith</div>
      <div style={{ ...row, marginTop: 8, paddingLeft: 48 }}><Icon d={FOLDER} /> Personal documents</div>
      {["AB12CDGP", "XY34ZZGP"].map(p => (
        <div key={p} style={{ ...row, marginTop: 8, paddingLeft: 48, fontFamily: "DM Mono,monospace" }}><Icon d={FOLDER} /> {p}</div>
      ))}
    </div>
  ),
  files: () => (
    <div style={box} role="img" aria-label="In John Smith's folder, ID and proof of address are in Personal documents, and the ownership certificate is in the folder for the car AB12CDGP">
      <div style={{ ...row, fontWeight: 700 }}><Icon d={FOLDER} /> John Smith</div>
      <div style={{ ...row, marginTop: 8, paddingLeft: 24 }}><Icon d={FOLDER} /> Personal documents</div>
      {["ID.pdf", "Proof of address.pdf"].map(n => (
        <div key={n} style={{ ...row, marginTop: 8, paddingLeft: 48 }}><Icon d={FILE} /> {n}</div>
      ))}
      <div style={{ ...row, marginTop: 8, paddingLeft: 24, fontFamily: "DM Mono,monospace" }}><Icon d={FOLDER} /> AB12CDGP</div>
      <div style={{ ...row, marginTop: 8, paddingLeft: 48 }}><Icon d={FILE} /> Ownership certificate.pdf</div>
    </div>
  ),
  share: () => (
    <div style={box} role="img" aria-label="Sharing set to Restricted with one person added, and Anyone with the link crossed out">
      <div style={{ ...label, marginTop: 0 }}>People with access</div>
      <div style={row}><div style={field}>agent@example.com</div><span style={{ color: "var(--text2)" }}>Viewer</span></div>
      <div style={label}>General access</div>
      <div style={{ ...row, color: "var(--green)", fontWeight: 700 }}><Icon d={LOCK} color="var(--green)" /> Restricted <Icon d={CHECK} color="var(--green)" /></div>
      <div style={{ ...row, marginTop: 6, color: "var(--red)" }}><Icon d={LINK} color="var(--red)" /> <s>Anyone with the link</s> <Icon d={CROSS} color="var(--red)" /></div>
    </div>
  ),
  paste: () => (
    <div style={box} role="img" aria-label="The Google Drive link pasted beside ID in VelGenius, next to the Save link button">
      <div style={{ ...row, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 600, width: 30 }}>ID</span>
        <div style={{ ...field, flexBasis: 150 }}>https://drive.google.com/…</div>
        <span style={{ border: "1px solid var(--border2)", borderRadius: 8, padding: "6px 10px", fontWeight: 600 }}>Save link</span>
      </div>
    </div>
  ),
};

export function HelpArt({ name }) {
  const Art = ART[name];
  return Art ? <Art /> : null;
}
