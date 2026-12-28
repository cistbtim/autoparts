// One-time setup for phone notices. Run it once per country, from the project folder:  node scripts/setup-push.mjs
// It makes the two passwords, stores them in Cloudflare (Worker secret PUSH_KEYS) and never shows them or writes them to a file.
// At the end it prints one line of SQL with a fingerprint of the database password; that line is not a secret.
import { spawn } from "node:child_process";
import { webcrypto as crypto } from "node:crypto";

const SITE = process.env.PUSH_SITE || "https://velgenius.com";
const b64 = (b) => Buffer.from(b).toString("base64url");

// New keys would silently switch off every phone that already gets notices
const live = await fetch(`${SITE}/api/push/key`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
if (live?.key && !process.argv.includes("--replace")) {
  console.log("Phone notices are already set up. Nothing was changed.");
  console.log("To make new keys anyway, add --replace. Everybody must then turn notices on again.");
  process.exit(0);
}

const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const { x, y, d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
const db = b64(crypto.getRandomValues(new Uint8Array(32)));

const child = spawn("npx wrangler secret put PUSH_KEYS", { shell: true, stdio: ["pipe", "inherit", "inherit"] });
child.stdin.end(JSON.stringify({ jwk: { x, y, d }, db }));
const code = await new Promise((done) => { child.on("close", done); });
if (code !== 0) {
  console.log("\nCloudflare did not store the keys. Sign in first with:  npx wrangler login   and run this again.");
  process.exit(1);
}

const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(db))).toString("hex");
console.log("\nStored in Cloudflare. Last step: run this line in the Supabase SQL Editor:\n");
console.log(`insert into ws_push_config (id, secret_sha256) values (1, '${hash}') on conflict (id) do update set secret_sha256 = excluded.secret_sha256;`);
