// Header of the supplier quote portals: the shop that is asking for the quote, not the system-wide banner.
import { useState, useEffect } from "react";
import { api } from "../lib/api.js";
import { toLogoUrl } from "../lib/helpers.js";

// Inquiries raised without a branch belong to Speedgrand Auto Spares.
const DEFAULT_BRANCH_ID = "1bb00a87-a687-4faa-8bfd-d1ffabbcc2d7";
const DEFAULT_SHOP = { name: "Speedgrand Auto Spares" };

export function ShopHeader({ branchId }) {
  const [shop, setShop] = useState(null);

  useEffect(() => {
    let live = true;
    api.get("branches", `id=eq.${encodeURIComponent(branchId || DEFAULT_BRANCH_ID)}&select=name,shop_name,address,phone,logo_url,logo_data`)
      .then((r) => { if (live) setShop((Array.isArray(r) && r[0]) || DEFAULT_SHOP); })
      .catch(() => { if (live) setShop(DEFAULT_SHOP); });
    return () => { live = false; };
  }, [branchId]);

  const name = shop?.shop_name || shop?.name || "";
  const logo = shop?.logo_url ? toLogoUrl(shop.logo_url) : shop?.logo_data;
  const contact = [shop?.address?.trim(), shop?.phone].filter(Boolean).join(" · ");

  return (
    <header style={{ textAlign: "center", margin: "8px 0 20px", minHeight: 62 }}>
      {logo && <img src={logo} alt="" referrerPolicy="no-referrer" onError={(e) => { e.target.style.display = "none"; }}
        // Same width as the cards below; the height cap only stops a square logo filling the screen.
        style={{ width: "100%", height: "auto", maxHeight: 340, objectFit: "contain", borderRadius: "var(--radius)", display: "block", marginBottom: 10 }} />}
      <div style={{ fontFamily: "Rajdhani,sans-serif", fontWeight: 700, fontSize: 26, color: "var(--text)", lineHeight: 1.2 }}>{name}</div>
      {contact && <div style={{ color: "var(--text2)", fontSize: 12, marginTop: 4 }}>{contact}</div>}
      <div style={{ color: "var(--text3)", fontSize: 12, marginTop: 4 }}>Supplier Quotation Portal</div>
    </header>
  );
}
