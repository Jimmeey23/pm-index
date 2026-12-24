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
import { useDb, graph, graphAll, shared, syncDaily, spendTotals, lifetimeSpend, accounts, MetaBusy } from "./meta.js";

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
const RAW_SQL = fs.readFileSync(path.join(here, "raw-leads.sql"), "utf8");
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

useDb(pool);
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

// Raw lead rows (with contact details) for the /leads page. Locked by ADMIN_KEY when it is set.
const RAW_SOURCES = ["meta", "google", "supabase", "momence"];
app.get("/api/raw-leads", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const key = process.env.ADMIN_KEY;
  if (key && req.get("x-admin-key") !== key) return res.status(401).json({ code: "key", error: "Enter the admin key to see raw leads" });
  if (!pool) return res.status(503).json({ error: "DATABASE_URL is not set" });
  const src = String(req.query.src || "");
  if (!RAW_SOURCES.includes(src)) return res.status(400).json({ error: "src must be one of " + RAW_SOURCES.join(", ") });
  try {
    const rows = await cached("raw:" + src, async () => (await pool.query(RAW_SQL, [src])).rows[0].j, req.query.fresh === "1");
    res.json({ src, at: new Date().toISOString(), rows });
  } catch (e) {
    console.error("raw-leads query failed:", e.message);
    res.status(502).json({ error: "The database query failed", detail: e.code || "see server logs" });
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

// Meta video ads play inside the dashboard: look up the ad's video, get a playable MP4 link with the
// Page's token (the ads token alone can't read video files), and redirect the <video> tag to it.
// Links from Meta's CDN expire, so they are cached for 30 minutes only. The token never leaves the server.
const pageTokens = new Map();
async function videoSource(adId) {
  const T = process.env.META_ACCESS_TOKEN;
  if (!T) throw Object.assign(new Error("META_ACCESS_TOKEN is not set"), { status: 503 });
  const a = await graph(adId + "?fields=creative{video_id,object_story_spec,asset_feed_spec{videos}}", T), c = a.creative || {};
  const vid = c.video_id || (c.object_story_spec && c.object_story_spec.video_data && c.object_story_spec.video_data.video_id) || (c.asset_feed_spec && c.asset_feed_spec.videos && c.asset_feed_spec.videos[0] && c.asset_feed_spec.videos[0].video_id);
  if (!vid) throw Object.assign(new Error("this ad has no video"), { status: 404 });
  const v = await graph(vid + "?fields=from", T), page = v.from && v.from.id;
  if (!page) throw new Error("the video has no Page");
  if (!pageTokens.has(page)) pageTokens.set(page, graph(page + "?fields=access_token", T).then((p) => p.access_token).catch((e) => { pageTokens.delete(page); throw e; }));
  const s = await graph(vid + "?fields=source", await pageTokens.get(page));
  if (!s.source) throw new Error("Meta returned no playable file");
  return s.source;
}
// ---- Live ads tracker (/live): Meta ads (active, inactive or both) with their delivery for a date range ----
const RANGES = { today: "today", yesterday: "yesterday", last_7d: "last_7d", last_30d: "last_30d", this_month: "this_month", last_month: "last_month", maximum: "maximum" };
const STATUSES = { active: ["ACTIVE"], inactive: ["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "ARCHIVED", "DELETED", "WITH_ISSUES", "DISAPPROVED", "IN_PROCESS", "PENDING_REVIEW"] };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const act = (list, type) => { const a = (list || []).find((x) => x.action_type === type); return a ? +a.value : 0; };
const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];
// range: a preset name, or "custom" with since/until (YYYY-MM-DD). status: active | inactive | all.
async function liveAds(range, since, until, status) {
  const T = process.env.META_ACCESS_TOKEN;
  if (!T) throw Object.assign(new Error("META_ACCESS_TOKEN is not set on the server"), { status: 503 });
  if (!accounts().length) throw Object.assign(new Error("META_AD_ACCOUNT_IDS is not set on the server"), { status: 503 });
  const want = status === "all" ? STATUSES.active.concat(STATUSES.inactive) : STATUSES[status];
  const adFilter = encodeURIComponent(JSON.stringify([{ field: "effective_status", operator: "IN", value: want }]));
  const window = range === "custom" ? "time_range=" + encodeURIComponent(JSON.stringify({ since, until })) : "date_preset=" + range;
  const rows = [];
  const stored = range === "maximum" ? null : await lifetimeSpend(); // lifetime spend from stored daily rows: no extra call
  for (const acc of accounts()) {
    // The list of ads changes rarely: shared by every period and refreshed every 15 minutes
    const ads = await shared(`ads:${acc}:${status}`, 15 * 60e3, () => graphAll(`${acc}/ads?fields=id,name,effective_status,created_time,campaign{name,daily_budget,lifetime_budget},adset{name,daily_budget,lifetime_budget},creative{thumbnail_url,object_type,video_id}&filtering=${adFilter}&limit=200`, T));
    // Insights for just these ads, 50 ids a call: one account-wide call over a long period is too big for Meta
    const ids = ads.map((a) => a.id), chunks = []; for (let k = 0; k < ids.length; k += 50) chunks.push(ids.slice(k, k + 50));
    const byIds = (c) => encodeURIComponent(JSON.stringify([{ field: "ad.id", operator: "IN", value: c }]));
    // Meta answers "Please reduce the amount of data…" when a batch is too heavy: halve it and retry, down to one ad
    const split = (fn) => async function run(c) {
      try { return await fn(c); } catch (e) {
        if (!/reduce the amount of data/i.test(e.message) || c.length < 2) throw e;
        const h = c.length >> 1; return (await run(c.slice(0, h))).concat(await run(c.slice(h)));
      }
    };
    const pool = async (fn) => { const go = split(fn), out = []; for (let k = 0; k < chunks.length; k += 4) out.push(...(await Promise.all(chunks.slice(k, k + 4).map(go))).flat()); return out; };
    const [ins, life] = await Promise.all([
      pool((c) => graphAll(`${acc}/insights?level=ad&${window}&fields=ad_id,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,inline_link_click_ctr,cpc,cpm,actions&filtering=${byIds(c)}&limit=100`, T)),
      // Lifetime spend changes slowly: fetch it at most every 30 minutes per account and status
      range === "maximum" || stored ? null : shared(`life:${acc}:${status}`, 60 * 60e3, () => pool((c) => graphAll(`${acc}/insights?level=ad&date_preset=maximum&fields=ad_id,spend&filtering=${byIds(c)}&limit=100`, T)))
    ]);
    const lifeBy = stored || new Map((life || ins).map((i) => [i.ad_id, +i.spend || 0]));
    const byAd = new Map(ins.map((i) => [i.ad_id, i]));
    for (const a of ads) {
      const active = a.effective_status === "ACTIVE";
      // Inactive ads only matter if they ever spent; skip drafts and never-delivered ads
      if (!active && !lifeBy.get(a.id)) continue;
      const i = byAd.get(a.id) || {}, c = a.creative || {};
      const spend = +i.spend || 0, leads = LEAD_TYPES.reduce((n, t) => Math.max(n, act(i.actions, t)), 0), lpv = act(i.actions, "landing_page_view");
      const budget = (a.adset && (+a.adset.daily_budget || +a.adset.lifetime_budget)) || (a.campaign && (+a.campaign.daily_budget || +a.campaign.lifetime_budget)) || 0;
      rows.push({
        id: a.id, name: a.name, status: a.effective_status, active, campaign: a.campaign && a.campaign.name || "", adset: a.adset && a.adset.name || "", created: a.created_time,
        thumb: c.thumbnail_url || "", video: !!c.video_id || c.object_type === "VIDEO", budget: budget / 100,
        spend, lifeSpend: lifeBy.get(a.id) || 0, impressions: +i.impressions || 0, reach: +i.reach || 0, frequency: +i.frequency || 0, clicks: +i.clicks || 0, linkClicks: +i.inline_link_clicks || 0,
        ctr: +i.ctr || 0, linkCtr: +i.inline_link_click_ctr || 0, cpc: +i.cpc || 0, cpm: +i.cpm || 0, lpv, videoViews: act(i.actions, "video_view"), leads,
        cpl: leads ? spend / leads : null
      });
    }
  }
  return { range, since, until, status, at: new Date().toISOString(), rows };
}
app.get("/api/live-ads", async (req, res) => {
  const q = req.query, status = ["active", "inactive", "all"].includes(q.status) ? q.status : "active";
  let range = RANGES[q.range] || (q.range === "custom" ? "custom" : "today"), since = "", until = "";
  if (range === "custom") {
    since = String(q.since || ""); until = String(q.until || "");
    if (!ISO.test(since) || !ISO.test(until)) return res.status(400).json({ error: "since and until must be YYYY-MM-DD" });
    if (since > until) [since, until] = [until, since];
  }
  try {
    // Shared by every server instance: 5 minutes when the period includes today, an hour for past periods
    const live = range === "custom" ? until >= new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10) : !["yesterday", "last_month"].includes(range);
    const one = (st) => shared(`live:${range}:${since}:${until}:${st}`, (live ? Number(process.env.LIVE_CACHE_SECONDS || 300) : 3600) * 1000, () => liveAds(range, since, until, st), q.fresh === "1");
    // "all" reuses the cached active and inactive lists, so switching status doesn't refetch everything
    const data = status === "all" ? await Promise.all([one("active"), one("inactive")]).then(([x, y]) => Object.assign({}, x, { status, rows: x.rows.concat(y.rows) })) : await one(status);
    res.set("Cache-Control", "no-store").json(data);
  } catch (e) {
    console.warn("live-ads:", e.message);
    res.status(e.status || 502).json({ error: e.message, until: e.until });
  }
});

// Main dashboard Meta spend, straight from Meta: per-ad totals from the stored daily rows, in the same
// shape as the old Creative Performance sheet file. Falls back to that file until the first sync is done.
const STATIC_SPEND = path.join(root, "public/legacy/data_spend.js");
app.get("/api/meta-spend.js", async (_req, res) => {
  res.set("Content-Type", "application/javascript; charset=utf-8").set("Cache-Control", "public, max-age=300");
  try {
    const t = await spendTotals();
    if (t && t.complete) return res.send(`// Meta ad-level spend from the Meta Marketing API (daily rows summed), up to ${t.through}.\n// [spend, impressions, clicks, link clicks, landing page views, Meta-reported leads, first day with spend, last day with spend]\nconst M_SPEND = ${JSON.stringify(t.spend)};\nconst M_SPEND_THROUGH = ${JSON.stringify(t.through)};\nconst M_SPEND_SOURCE = "Meta";\n`);
  } catch (e) { console.warn("meta-spend:", e.message); }
  res.send(fs.readFileSync(STATIC_SPEND, "utf8"));
});
// Brings the stored daily Meta spend up to date (every few hours at most; locked so only one runs).
// The dashboard pages call it after loading; a scheduler can call it too.
app.all("/api/meta-sync", async (req, res) => {
  const r = await syncDaily(45e3, req.query.force === "1").catch((e) => ({ ok: false, why: e.message }));
  res.set("Cache-Control", "no-store").json(r);
});

const videoCache = new Map();
app.get("/api/video/:adId", async (req, res) => {
  const id = req.params.adId;
  if (!/^\d{10,25}$/.test(id)) return res.status(400).send("Bad ad id");
  const hit = videoCache.get(id);
  try {
    let src = hit && Date.now() - hit.at < 30 * 60000 ? hit.src : null;
    if (!src) { src = await videoSource(id); videoCache.set(id, { at: Date.now(), src }); }
    res.set("Cache-Control", "private, max-age=600").redirect(302, src);
  } catch (e) {
    console.warn("video " + id + ":", e.message);
    res.status(e.status || 502).send("Could not load the video: " + e.message);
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
