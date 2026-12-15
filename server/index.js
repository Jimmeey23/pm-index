// Node server: serves the dashboard and two data routes.
//   GET /api/leads                 runs the attribution query against Supabase Postgres (DATABASE_URL)
//   GET /api/sheets/:name          returns a public Google Sheet tab as CSV
import express from "express";
import compression from "compression";
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const isProd = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT || 5173);
const CACHE_MS = Number(process.env.CACHE_SECONDS || 120) * 1000;

// Public sheets the dashboard reads. Each must be shared as "Anyone with the link can view".
const SHEETS = {
  "meta-creative": { id: process.env.META_SHEET_ID || "1D8vNGYD-lh9biuS6BQC14kCrjeXBCewfTIRiIwX8NyA", tab: process.env.META_SHEET_TAB || "Creative Performance v2" },
  "qualified-sales": { id: process.env.SALES_SHEET_ID || "1P1SbB7yVHcldudvuGUOWfm44a2nf4hQeuBJqjVmLyVg", gid: process.env.SALES_SHEET_GID || "0" }
};

const LEADS_SQL = fs.readFileSync(path.join(here, "leads.sql"), "utf8");
// Percent-encode the password so special characters (@ # / ? % :) work even if pasted raw
function encodeDbUrl(u) {
  const m = /^(postgres(?:ql)?:\/\/)([^:\/@]+):(.*)@([^@]+)$/.exec(String(u).trim().replace(/^["']|["']$/g, ""));
  if (!m) return u;
  let pw = m[3];
  try { pw = decodeURIComponent(pw); } catch { /* raw % in password: encode as-is */ }
  return m[1] + m[2] + ":" + encodeURIComponent(pw) + "@" + m[4];
}
const pool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: encodeDbUrl(process.env.DATABASE_URL), max: 3, ssl: process.env.PGSSL === "disable" ? false : { rejectUnauthorized: false }, statement_timeout: 60000 })
  : null;

const cache = new Map();
async function cached(key, fn, fresh = false) {
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (hit && hit.pending) return hit.pending;
  const pending = fn().then((value) => { cache.set(key, { at: Date.now(), value }); return value; }).catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { ...(hit || {}), pending });
  return pending;
}

const app = express();
app.disable("x-powered-by");
app.use(compression());

app.get("/api/health", (_req, res) => res.json({ ok: true, database: !!pool, sheets: Object.keys(SHEETS) }));

app.get("/api/leads", async (req, res) => {
  if (!pool) return res.status(503).json({ code: "no-database", error: "DATABASE_URL is not set, so the page shows its bundled snapshot" });
  try {
    const snap = await cached("leads", async () => { const r = await pool.query(LEADS_SQL); return r.rows[0].j; }, req.query.fresh === "1");
    res.set("Cache-Control", "no-store").json(snap);
  } catch (e) {
    console.error("leads query failed:", e.message);
    res.status(502).json({ code: "query-failed", error: "The database query failed", detail: e.code || (/Invalid URL/.test(e.message) ? "DATABASE_URL is not a valid connection string" : "see server logs") });
  }
});

app.get("/api/sheets/:name", async (req, res) => {
  const s = SHEETS[req.params.name];
  if (!s) return res.status(404).send("Unknown sheet");
  const url = s.tab
    ? `https://docs.google.com/spreadsheets/d/${s.id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(s.tab)}`
    : `https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv&gid=${encodeURIComponent(s.gid)}`;
  try {
    const csv = await cached("sheet:" + req.params.name, async () => {
      let r;
      try { r = await fetch(url, { redirect: "follow" }); } catch (e) { throw new Error("this server could not reach Google (" + (e.cause && e.cause.code || e.message) + ")"); }
      const type = r.headers.get("content-type") || "";
      if (!r.ok || type.includes("text/html")) throw new Error(r.status === 200 ? "the sheet is not public" : "Google returned " + r.status);
      return r.text();
    }, req.query.fresh === "1");
    res.set("Content-Type", "text/csv; charset=utf-8").set("Cache-Control", "no-store").send(csv);
  } catch (e) {
    res.status(502).send(`Could not read the ${req.params.name} sheet: ${e.message}.` + (/not public|returned 40/.test(e.message) ? ' Share it as "Anyone with the link can view".' : ""));
  }
});

if (process.env.VERCEL) {
  // On Vercel, api/index.js serves this app as a function; static files come from dist
} else if (isProd) {
  const dist = path.join(root, "dist");
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
}

if (!process.env.VERCEL) app.listen(PORT, () => console.log(`Physique 57 ad attribution running on http://localhost:${PORT} (${isProd ? "production" : "development"})`));

export default app;
