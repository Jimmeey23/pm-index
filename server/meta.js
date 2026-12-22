// Everything that talks to the Meta Graph API goes through here, so the ad account is never flooded.
//
// Why: on Vercel every function instance has its own memory, so a per-instance cache still let many
// instances call Meta at once, and long periods were split into many batches. Meta then blocked the
// account ("There have been too many calls to this ad-account").
//
// What this does:
//  - One queue per instance: at most 2 Meta calls at a time, spaced out.
//  - Reads Meta's usage headers on every reply. Once the account passes USAGE_PAUSE % of its allowance,
//    or Meta rate-limits us, a cool-down is stored in Postgres and every instance stops calling Meta
//    until it ends.
//  - shared(): results are cached in Postgres (table meta_kv), so all instances share one copy. When
//    Meta is cooling down or fails, the last good copy is served instead of an error.
//  - Daily per-ad Meta spend is stored in meta_ad_daily and refreshed incrementally (syncDaily), so the
//    main dashboard's Meta spend comes straight from Meta and lifetime spend needs no extra calls.

export const GRAPH = "https://graph.facebook.com/v21.0/";
const USAGE_PAUSE = Number(process.env.META_USAGE_PAUSE || 75);
const DAILY_FROM = process.env.META_DAILY_FROM || "2026-09-17"; // the main dashboard's "Since 17 Sep" window
const SYNC_EVERY_MS = Number(process.env.META_SYNC_HOURS || 3) * 3600e3;

let db = null, ready = null;
export function useDb(pool) { db = pool; }
async function ensure() {
  if (!db) return false;
  if (!ready) ready = db.query(`
    create table if not exists meta_kv (key text primary key, at timestamptz not null default now(), value jsonb);
    create table if not exists meta_ad_daily (ad_id text not null, day date not null, spend numeric not null default 0, impr bigint not null default 0,
      clicks bigint not null default 0, link_clicks bigint not null default 0, lpv bigint not null default 0, leads bigint not null default 0, primary key (ad_id, day));`)
    .then(() => true).catch((e) => { console.warn("meta cache tables:", e.message); ready = null; return false; });
  return ready;
}
async function kvGet(key) { if (!(await ensure())) return null; const r = await db.query("select at, value from meta_kv where key = $1", [key]); return r.rows[0] ? { at: +r.rows[0].at, value: r.rows[0].value } : null; }
async function kvSet(key, value) { if (!(await ensure())) return; await db.query("insert into meta_kv (key, at, value) values ($1, now(), $2) on conflict (key) do update set at = now(), value = excluded.value", [key, JSON.stringify(value)]); }
// Take a lock for ms: true when this caller got it
async function lock(key, ms) {
  if (!(await ensure())) return true;
  const r = await db.query(`insert into meta_kv (key, at, value) values ($1, now(), $2) on conflict (key) do update set at = now(), value = excluded.value
    where (meta_kv.value->>'until')::bigint < $3 returning key`, [key, JSON.stringify({ until: Date.now() + ms }), Date.now()]);
  return r.rowCount > 0;
}
async function unlock(key) { if (await ensure()) await db.query("delete from meta_kv where key = $1", [key]); }

// ---- cool-down shared by every instance ----
let coolUntil = 0, coolChecked = 0;
export class MetaBusy extends Error { constructor(until) { super("Meta is limiting requests to the ad account. Showing the last saved numbers; live updates resume " + when(until) + "."); this.status = 429; this.until = until; } }
const when = (t) => { const m = Math.max(1, Math.round((t - Date.now()) / 60e3)); return m < 60 ? `in about ${m} min` : `in about ${Math.round(m / 60)} h`; };
async function coolDown(ms, why) {
  coolUntil = Math.max(coolUntil, Date.now() + ms);
  console.warn(`meta: pausing calls for ${Math.round(ms / 1000)}s (${why})`);
  try { await kvSet("cooldown", { until: coolUntil, why }); } catch { /* memory still holds it */ }
}
export async function coolingUntil() {
  if (Date.now() - coolChecked > 15e3) { coolChecked = Date.now(); try { const c = await kvGet("cooldown"); if (c && c.value && c.value.until > coolUntil) coolUntil = c.value.until; } catch { /* no db */ } }
  return coolUntil > Date.now() ? coolUntil : 0;
}
// Meta's usage headers: business use case usage (per ad account) and ad account usage
function readUsage(h) {
  let pct = 0, wait = 0;
  try { for (const list of Object.values(JSON.parse(h.get("x-business-use-case-usage") || "{}"))) for (const u of list) { pct = Math.max(pct, u.call_count || 0, u.total_time || 0, u.total_cputime || 0); wait = Math.max(wait, (u.estimated_time_to_regain_access || 0) * 60e3); } } catch { /* absent */ }
  try { const a = JSON.parse(h.get("x-ad-account-usage") || "{}"); pct = Math.max(pct, a.acc_id_util_pct || 0); if (a.reset_time_duration) wait = Math.max(wait, a.reset_time_duration * 1000); } catch { /* absent */ }
  try { const a = JSON.parse(h.get("x-app-usage") || "{}"); pct = Math.max(pct, a.call_count || 0, a.total_time || 0, a.total_cputime || 0); } catch { /* absent */ }
  return { pct, wait };
}
const RATE_CODES = new Set([4, 17, 32, 613, 80000, 80003, 80004, 80014]);
const isRate = (e) => e && (RATE_CODES.has(e.code) || e.error_subcode === 2446079 || /too many calls|rate limit|request limit|User request limit/i.test(e.message || ""));

// ---- the queue ----
let active = 0, last = 0;
const waiting = [];
async function slot() {
  if (active >= 2) await new Promise((r) => waiting.push(r));
  active++;
  const gap = 120 - (Date.now() - last); if (gap > 0) await new Promise((r) => setTimeout(r, gap));
  last = Date.now();
}
function release() { active--; const n = waiting.shift(); if (n) n(); }

// One Graph request (url already has the token). Throws MetaBusy instead of calling while cooling down.
export async function metaFetch(url) {
  const until = await coolingUntil(); if (until) throw new MetaBusy(until);
  await slot();
  try {
    const r = await fetch(url), j = await r.json().catch(() => ({}));
    const u = readUsage(r.headers);
    if (j.error && isRate(j.error)) { await coolDown(Math.max(u.wait, 10 * 60e3), j.error.message); throw new MetaBusy(coolUntil); }
    if (u.pct >= USAGE_PAUSE) await coolDown(Math.max(u.wait, 5 * 60e3), `usage at ${u.pct}%`);
    if (!r.ok || j.error) throw Object.assign(new Error((j.error && j.error.message) || "Graph " + r.status), { meta: j.error });
    return j;
  } finally { release(); }
}
const withToken = (p, token) => GRAPH + p + (p.includes("?") ? "&" : "?") + "access_token=" + encodeURIComponent(token);
export const graph = (p, token) => metaFetch(withToken(p, token));
// Every page of a list. Halves the page size when Meta says a page is too big.
export async function graphAll(p, token, max = 5000) {
  let out = [], url = withToken(p, token);
  while (url && out.length < max) {
    let j;
    try { j = await metaFetch(url); } catch (e) {
      const lim = +((url.match(/[?&]limit=(\d+)/) || [])[1] || 0);
      if (/reduce the amount of data/i.test(e.message) && lim > 5) { url = url.replace(/([?&]limit=)\d+/, "$1" + (lim >> 1)); continue; }
      throw e;
    }
    out = out.concat(j.data || []); url = j.paging && j.paging.next;
  }
  return out;
}

// ---- cache shared by every instance, with the last good copy as a fallback ----
const mem = new Map();
const staleOf = (v, note) => (Array.isArray(v) || !v || typeof v !== "object" ? v : Object.assign({}, v, { stale: true, note }));
export async function shared(key, ttlMs, fn, fresh = false) {
  const m = mem.get(key);
  if (!fresh && m && m.value && Date.now() - m.at < ttlMs) return m.value;
  if (m && m.pending) return m.pending;
  const run = (async () => {
    let saved = null; try { saved = await kvGet("c:" + key); } catch { /* no db */ }
    if (saved && !fresh && Date.now() - saved.at < ttlMs) return keep(saved.at, saved.value);
    const until = await coolingUntil();
    if (until) { if (saved) return keep(saved.at, staleOf(saved.value, new MetaBusy(until).message)); throw new MetaBusy(until); }
    // Another instance is already fetching this: wait briefly for its result rather than calling Meta too
    if (db && !(await lock("lock:" + key, 90e3))) {
      for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 1500)); const s = await kvGet("c:" + key).catch(() => null); if (s && (!saved || s.at > saved.at)) return keep(s.at, s.value); }
      if (saved) return keep(saved.at, staleOf(saved.value, "Showing the last saved numbers while another request finishes."));
    }
    try {
      const value = await fn();
      await kvSet("c:" + key, value).catch(() => {});
      return keep(Date.now(), value);
    } catch (e) {
      if (saved) return keep(saved.at, staleOf(saved.value, e instanceof MetaBusy ? e.message : "Meta didn't answer (" + e.message + "). Showing the last saved numbers."));
      throw e;
    } finally { if (db) await unlock("lock:" + key).catch(() => {}); }
  })();
  function keep(at, value) { mem.set(key, { at, value }); return value; }
  mem.set(key, Object.assign({}, m, { pending: run }));
  try { return await run; } finally { const x = mem.get(key); if (x && x.pending === run) { delete x.pending; if (!x.value) mem.delete(key); } }
}

// ---- daily per-ad spend, kept in Postgres ----
const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];
const act = (list, type) => { const a = (list || []).find((x) => x.action_type === type); return a ? +a.value : 0; };
const iso = (d) => new Date(d).toISOString().slice(0, 10);
export function accounts() {
  return String(process.env.META_AD_ACCOUNT_IDS || "").split(",").map((x) => x.trim()).filter(Boolean).map((x) => (x.startsWith("act_") ? x : "act_" + x));
}
// Fetch whole weeks from the stored cursor up to today (always re-reading the last 3 days, which Meta
// still revises), within budgetMs. Returns how far it got. Safe to call often: it locks and rate-limits itself.
export async function syncDaily(budgetMs = 45e3, force = false) {
  const T = process.env.META_ACCESS_TOKEN;
  if (!T || !accounts().length || !(await ensure())) return { ok: false, why: "no token, ad account or database" };
  const state = (await kvGet("daily")) || { value: {} }, st = state.value || {};
  if (!force && st.syncedAt && Date.now() - st.syncedAt < SYNC_EVERY_MS) return { ok: true, through: st.through, skipped: true };
  if (await coolingUntil()) return { ok: false, why: "cooling down" };
  if (!(await lock("lock:daily", budgetMs + 15e3))) return { ok: true, through: st.through, busy: true };
  const t0 = Date.now(), today = iso(Date.now());
  let from = st.through ? iso(Date.parse(st.through) - 2 * 864e5) : DAILY_FROM, done = false;
  try {
    while (from <= today && Date.now() - t0 < budgetMs) {
      const to = iso(Math.min(Date.parse(from) + 6 * 864e5, Date.parse(today)));
      const range = encodeURIComponent(JSON.stringify({ since: from, until: to })), spent = encodeURIComponent('[{"field":"spend","operator":"GREATER_THAN","value":0}]');
      const rows = [];
      for (const acc of accounts()) rows.push(...(await graphAll(`${acc}/insights?level=ad&time_range=${range}&time_increment=1&fields=ad_id,date_start,spend,impressions,clicks,inline_link_clicks,actions&filtering=${spent}&limit=200`, T, 50000)));
      if (rows.length) {
        const v = [], args = [];
        rows.forEach((r, i) => { const b = i * 8; v.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`); args.push(r.ad_id, r.date_start, +r.spend || 0, +r.impressions || 0, +r.clicks || 0, +r.inline_link_clicks || 0, act(r.actions, "landing_page_view"), LEAD_TYPES.reduce((n, t) => Math.max(n, act(r.actions, t)), 0)); });
        for (let k = 0; k < v.length; k += 500) {
          const part = v.slice(k, k + 500).map((x) => x.replace(/\$(\d+)/g, (_, n) => "$" + (n - k * 8)));
          await db.query(`insert into meta_ad_daily (ad_id, day, spend, impr, clicks, link_clicks, lpv, leads) values ${part.join(",")}
            on conflict (ad_id, day) do update set spend = excluded.spend, impr = excluded.impr, clicks = excluded.clicks, link_clicks = excluded.link_clicks, lpv = excluded.lpv, leads = excluded.leads`, args.slice(k * 8, (k + 500) * 8));
        }
      }
      st.through = to; await kvSet("daily", st);
      from = iso(Date.parse(to) + 864e5);
    }
    done = from > today;
    if (done) { st.syncedAt = Date.now(); await kvSet("daily", st); }
    return { ok: true, through: st.through, done };
  } catch (e) {
    return { ok: false, through: st.through, why: e.message };
  } finally { await unlock("lock:daily").catch(() => {}); }
}
// Per-ad totals in the main dashboard's M_SPEND shape:
// [spend, impressions, clicks, link clicks, landing page views, Meta leads, first day with spend, last day with spend]
export async function spendTotals() {
  if (!(await ensure())) return null;
  const st = await kvGet("daily"); if (!st || !st.value || !st.value.through) return null;
  const r = await db.query(`select ad_id, sum(spend)::float s, sum(impr)::bigint i, sum(clicks)::bigint c, sum(link_clicks)::bigint l, sum(lpv)::bigint p, sum(leads)::bigint d,
    min(day) filter (where spend > 0) f, max(day) filter (where spend > 0) t from meta_ad_daily where day >= $1 group by ad_id having sum(spend) > 0`, [DAILY_FROM]);
  const out = {};
  for (const x of r.rows) out[x.ad_id] = [Math.round(x.s), +x.i, +x.c, +x.l, +x.p, +x.d, iso(x.f), iso(x.t)];
  return { spend: out, through: st.value.through, complete: !!st.value.syncedAt };
}
// Lifetime spend per ad from the stored days (no extra Meta call)
export async function lifetimeSpend() {
  const t = await spendTotals().catch(() => null);
  if (!t || !t.complete) return null;
  return new Map(Object.entries(t.spend).map(([id, s]) => [id, s[0]]));
}
