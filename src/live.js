// Live active-ads tracker: polls /api/live-ads (Meta delivery) and /api/leads (website sign-ups traced to
// ads, with Momence trials and purchases), joins them per ad, and redraws the table every minute.
// Outcomes use the same rules as the main dashboard's Ads table, so the numbers agree.
import "./live.css";

const POLL_MS = 60000;
const START = Date.UTC(2026, 8, 17); // the main dashboard's "Since 17 Sep" window
const STUDIOS = { B: "Bandra", K: "Kemps Corner", C: "Copper & Cloves", P: "Plash Pilates", H: "Kenkere House", X: "Other" };
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n0 = (v) => (v == null || !isFinite(v) ? "–" : Math.round(v).toLocaleString("en-IN"));
const inr = (v) => (v == null || !isFinite(v) || v === 0 ? "–" : "₹" + Math.round(v).toLocaleString("en-IN"));
const inrC = (v) => {
  if (v == null || !isFinite(v) || v === 0) return "–";
  const a = Math.abs(v), sg = v < 0 ? "-" : "";
  const c = (x, u) => sg + "₹" + (+x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0)).toLocaleString("en-IN") + u;
  if (a >= 1e7) return c(a / 1e7, " Cr");
  if (a >= 1e5) return c(a / 1e5, " L");
  if (a >= 1e3) return c(a / 1e3, "K");
  return sg + "₹" + Math.round(a);
};
const inr2 = (v) => (v == null || !isFinite(v) || v === 0 ? "–" : "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
const pc = (v) => (v == null || !isFinite(v) ? "–" : v.toFixed(2) + "%");
const pr = (v) => (v == null || !isFinite(v) ? "–" : (v * 100).toFixed(1) + "%");
const dec = (v) => (!v ? "–" : v.toFixed(2));
const roas = (v) => (v ? v.toFixed(2) + "×" : "–");

// d: drill-down kind (cells you can tap). b: column from the website backend and Momence, not Meta.
const ROAS = (v) => (v ? `<span class="pill ${v >= 1 ? "good" : "bad"}">${roas(v)}</span>` : "–");
// Named and counted as in the main dashboard's Ads table. Meta delivery and outcomes share one period:
// leads who signed up in the period, conversions by the period's last day, and spend in the period.
const ALL_COLS = [
  { k: "name", h: "Ad", l: true, key: true },
  { k: "spend", h: "Spend", key: true, f: inr, sum: true, t: "Meta spend in the selected period (live from Ads Manager)" },
  { k: "budget", h: "Daily budget", f: inr, t: "Ad set (or campaign) budget" },
  { k: "impressions", h: "Impr.", key: true, f: n0, sum: true },
  { k: "reach", h: "Reach", f: n0, sum: true },
  { k: "frequency", h: "Freq.", f: dec },
  { k: "cpm", h: "CPM", f: inr2, t: "Cost per 1,000 impressions" },
  { k: "clicks", h: "Clicks", f: n0, sum: true, t: "All clicks, including likes and profile taps" },
  { k: "linkClicks", h: "Link clicks", key: true, f: n0, sum: true },
  { k: "linkCtr", h: "Link CTR", f: pc },
  { k: "cpc", h: "CPC", f: inr2, t: "Cost per click (all clicks)" },
  { k: "lpv", h: "LP views", f: n0, sum: true, t: "Landing page views: the website loaded after a click" },
  { k: "videoViews", h: "Video views", f: n0, sum: true, t: "3-second video views" },
  { k: "leads", h: "Meta lead events", f: n0, sum: true, t: "Lead events Meta's pixel counted. Not unique people: one person can fire several" },
  { k: "lifeSpend", h: "Lifetime spend", f: inr, sum: true, t: "Meta spend since the ad launched" },
  { k: "bLeads", h: "Leads", key: true, f: n0, sum: true, b: true, d: "leads", t: "Unique people whose first website sign-up in the period came from this ad. Same as Leads in the main dashboard" },
  { k: "bTrials", h: "Trials", key: true, f: n0, sum: true, b: true, d: "trials", t: "Leads who checked in to a Momence class on or after signing up" },
  { k: "trialRate", h: "Trial rate", key: true, f: pr, b: true, t: "Trials ÷ leads whose Momence visits are loaded" },
  { k: "bConv", h: "Converted", key: true, f: n0, sum: true, b: true, d: "conv", t: "Leads whose first qualifying Momence purchase came by the period's last day (intro offers, credits, retail and free items don't count)" },
  { k: "convRate", h: "Lead → conv.", key: true, f: pr, b: true },
  { k: "bRev", h: "Revenue", key: true, f: inrC, sum: true, b: true, d: "conv", t: "Qualifying purchases by converted leads since they signed up, net of refunds" },
  { k: "cplB", h: "CPL", key: true, f: inr, b: true, t: "Spend ÷ leads" },
  { k: "cpt", h: "Cost / trial", f: inr, b: true, t: "Spend ÷ trials" },
  { k: "cac", h: "CAC", key: true, f: inr, b: true, t: "Spend ÷ converted" },
  { k: "roas", h: "ROAS", key: true, f: ROAS, b: true, t: "Revenue ÷ spend" }
];

const state = { status: "active", city: "", camp: "", set: "", fmt: "", show: "", from: "", to: "", cols: "key", range: "today", basis: "mom", q: "", sort: ["spend", -1], data: null, raw: null, prev: new Map(), at: 0, timer: null };

// ---- website leads and Momence outcomes ----
let SNAP = null, LEADS = [];
async function loadSnap() {
  try { const r = await fetch("/api/leads", { cache: "no-store" }); if (r.ok) { SNAP = await r.json(); SNAP.__live = true; } } catch { /* fall back */ }
  if (!SNAP) await new Promise((res) => { const sc = document.createElement("script"); sc.src = "/legacy/data_leads.js"; sc.onload = () => { try { SNAP = (0, eval)("SNAP"); } catch { /* none */ } res(); }; sc.onerror = res; document.head.appendChild(sc); });
  LEADS = parseLeads(SNAP);
}
// One entry per unique lead, decoded the same way as the main dashboard (public/legacy/app.js parse())
function parseLeads(snap) {
  if (!snap || !snap.r) return [];
  const atMonth = new Date(snap.at || Date.now()).getMonth() + 1, out = [];
  snap.r.split(" ").forEach((line, i) => {
    const m = line.match(/^(\d\d)(\d\d)([A-Z])([MGO])([mgu])([^.]*)(?:\.(\d+)(m?))?$/);
    if (!m || m[4] !== "M" || m[5] !== "m") return; // Meta leads matched to an exact ad id
    const mo = +m[1], date = Date.UTC(mo >= 9 && atMonth < 9 ? 2025 : 2026, mo - 1, +m[2]);
    if (date < START) return;
    const o = (snap.o || [])[i], nm = snap.nm && snap.nm[i];
    const ms = o ? (o[8] && o[6] !== "w" && o[6] !== "h" ? "p" : o[6] || "") : "";
    out.push({
      ad: "12025" + m[6] + "0493", date, studio: m[3], repeat: m[7] ? +m[7] : 1,
      name: nm ? nm[0].trim() : "", cls: nm ? nm[1] : "",
      momence: ms === "w" || ms === "h" || ms === "p", ms,
      known: !!o && o[0] != null, trial: !!o && o[0] != null && o[0] >= 0, td: o ? o[0] : null,
      conv: !!o && o[1] > 0, buys: o ? o[1] || 0 : 0, rev: o ? o[2] || 0 : 0, cd: o ? o[3] : null,
      first: o && o[4] != null && snap.it ? snap.it[o[4]] : "", stage: o ? o[7] || "" : "",
      purchases: (snap.pl && snap.pl[i]) || []
    });
  });
  return out;
}
const DAY = 864e5, isoD = (ms) => new Date(ms).toISOString().slice(0, 10);
const today0 = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
// The selected period as [first day, last day] in UTC-midnight ms, the same windows as the main dashboard
function win() {
  const t = today0(), d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth();
  switch (state.range) {
    case "today": return [t, t];
    case "yesterday": return [t - DAY, t - DAY];
    case "7": return [t - 6 * DAY, t];
    case "30": return [t - 29 * DAY, t];
    case "mtd": return [Date.UTC(y, m, 1), t];
    case "lm": return [Date.UTC(y, m - 1, 1), Date.UTC(y, m, 0)];
    case "custom": { const a = state.from ? Date.parse(state.from) : START, b = state.to ? Date.parse(state.to) : t; return a <= b ? [a, b] : [b, a]; }
    default: return [START, t];
  }
}
const RLABEL = () => { const [a, b] = win(), f = (x) => new Date(x).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }); return { today: "today", yesterday: "yesterday", "7": "last 7 days", "30": "last 30 days", mtd: "this month", lm: "last month", all: "since 17 Sep" }[state.range] || (a === b ? f(a) : f(a) + " – " + f(b)); };
// The main dashboard's spend for the same period, so the two can be compared side by side:
// Meta from the Creative Performance sheet (spread evenly over the days each ad ran) plus Google Ads daily cost.
let APP = null;
const loadGlobal = (src, names) => new Promise((res) => { const sc = document.createElement("script"); sc.src = src; sc.onload = () => { const o = {}; for (const n of names) try { o[n] = (0, eval)(n); } catch { /* missing */ } res(o); }; sc.onerror = () => res({}); document.head.appendChild(sc); });
async function loadApp() {
  if (APP) return;
  const [a, b] = await Promise.all([loadGlobal("/api/meta-spend.js", ["M_SPEND", "M_SPEND_THROUGH", "M_SPEND_SOURCE"]), loadGlobal("/legacy/data_google.js", ["G_DAILY", "G_ADS", "G_AGS"])]);
  APP = Object.assign({}, a, b);
}
function appSpend() {
  if (!APP || !APP.M_SPEND) return null;
  const [a, b] = win(), all = state.range === "all", day = (x) => Date.parse(x + "T00:00:00Z");
  let meta = 0, google = 0;
  for (const s of Object.values(APP.M_SPEND)) {
    if (all) { meta += s[0]; continue; }
    const f = day(s[6]), l = day(s[7]), lo = Math.max(f, a), hi = Math.min(l, b), run = Math.round((l - f) / DAY) + 1;
    if (hi >= lo) meta += s[0] * ((Math.round((hi - lo) / DAY) + 1) / run);
  }
  // Google: each ad's cost, times its campaign's share of daily spend inside the period (as the main dashboard)
  const share = {};
  for (const [cid, days] of Object.entries(APP.G_DAILY || {})) { let tot = 0, w = 0; for (const [k, v] of Object.entries(days)) { const d = Date.UTC(2026, +k.slice(0, 2) - 1, +k.slice(2)); tot += v; if (d >= a && d <= b) w += v; } share[cid] = tot ? w / tot : 0; }
  for (const g of APP.G_ADS || []) { const ag = (APP.G_AGS || {})[g[1]], camp = ag && ag[1]; google += (+g[4] || 0) * (all ? 1 : camp in share ? share[camp] : 0); }
  return { meta, google, through: APP.M_SPEND_THROUGH };
}
const counted = (l) => state.basis === "all" || l.momence;
function leadsOf(id) {
  const [a, b] = win(), cut = b < today0();
  return LEADS.filter((l) => l.ad === id && counted(l) && l.date >= a && l.date <= b)
    .map((l) => (cut && l.conv && l.cd != null && l.date + l.cd * DAY > b ? Object.assign({}, l, { conv: false, rev: 0, buys: 0 }) : l));
}
function outcome(ls) {
  const s = { bLeads: ls.length, bKnown: 0, bTrials: 0, bConv: 0, bRev: 0 };
  for (const l of ls) { if (l.known) s.bKnown++; if (l.trial) s.bTrials++; if (l.conv) { s.bConv++; s.bRev += l.rev; } }
  return s;
}
function derive(spend, s) {
  return { cplB: s.bLeads && spend ? spend / s.bLeads : null, trialRate: s.bKnown ? s.bTrials / s.bKnown : null, convRate: s.bLeads ? s.bConv / s.bLeads : null, ltv: s.bConv ? s.bRev / s.bConv : null, cpt: s.bTrials ? spend / s.bTrials : null, cac: s.bConv ? spend / s.bConv : null, roas: spend ? s.bRev / spend : null };
}
function join(rows) {
  return rows.map((r) => { const s = outcome(leadsOf(r.id)); return Object.assign({}, r, s, derive(r.spend, s)); });
}

// ---- data loading ----
async function load(fresh) {
  const st = $("#stat");
  try {
    const [a, b] = win(), r = await fetch(`/api/live-ads?range=custom&since=${isoD(a)}&until=${isoD(b)}&status=${state.status}${fresh ? "&fresh=1" : ""}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "server " + r.status);
    if (!SNAP || fresh || Date.now() - state.at >= POLL_MS) await loadSnap();
    await loadApp();
    state.raw = j; state.at = Date.parse(j.at) || Date.now(); fillOptions();
    st.className = j.stale ? "stat err" : "stat live"; if (j.stale) st.innerHTML = `<i class="dot"></i>${esc(j.note || "Showing saved numbers")}`; rebuild();
  } catch (e) {
    st.className = "stat err"; st.innerHTML = `<i class="dot"></i>${esc(e.message)}`;
    if (!state.data) $("#tbl").innerHTML = `<tbody><tr><td class="err-box l">Couldn't load live ads: ${esc(e.message)}</td></tr></tbody>`;
  }
}
function rebuild() { if (!state.raw) return; state.data = Object.assign({}, state.raw, { rows: join(state.raw.rows) }); draw(); }

function totals(rows) {
  const t = {}; for (const c of ALL_COLS) if (c.sum) t[c.k] = rows.reduce((s, r) => s + (r[c.k] || 0), 0);
  t.budget = rows.reduce((s, r) => s + (r.budget || 0), 0);
  t.frequency = t.reach ? t.impressions / t.reach : 0; t.cpm = t.impressions ? (t.spend / t.impressions) * 1000 : 0;
  t.linkCtr = t.impressions ? (t.linkClicks / t.impressions) * 100 : null; t.cpc = t.clicks ? t.spend / t.clicks : 0; t.cpl = t.leads ? t.spend / t.leads : null;
  t.bKnown = rows.reduce((s, r) => s + (r.bKnown || 0), 0); Object.assign(t, derive(t.spend, t));
  return t;
}

function draw() {
  const d = state.data; if (!d) return;
  const q = state.q.toLowerCase();
  let rows = d.rows.filter((r) => (!q || (r.name + " " + r.adset + " " + r.campaign).toLowerCase().includes(q))
    && (!state.city || cityOf(r) === state.city) && (!state.camp || r.campaign === state.camp) && (!state.set || r.adset === state.set)
    && (!state.fmt || (state.fmt === "video") === !!r.video)
    && (state.show === "spent" ? r.spend >= 1 : state.show === "leads" ? r.bLeads > 0 : state.show === "conv" ? r.bConv > 0 : state.show === "roas1" ? r.roas >= 1 : true));
  $("#reset").hidden = !(state.city || state.camp || state.set || state.fmt || state.show || state.q);
  $("#th").textContent = { active: "Active ads", inactive: "Inactive ads", all: "All ads" }[state.status];
  const [sk, sd] = state.sort;
  rows.sort((a, b) => { const x = a[sk] ?? -Infinity, y = b[sk] ?? -Infinity; return (typeof x === "string" ? x.localeCompare(y) : x - y) * sd; });
  const COLS = ALL_COLS.filter((c) => state.cols === "all" || c.key);
  const t = totals(rows), RL = RLABEL();
  const rate = (x, y) => (y ? Math.round((x / y) * 100) + "% of " + (y === t.bLeads ? "leads" : "trials") : "");
  $("#kpis").innerHTML = `<div class="kgrp"><div class="kh"><i class="tag meta">Meta</i>Delivery · ${RL}</div><div class="kr">${[
      [{ active: "Active ads", inactive: "Inactive ads", all: "Ads" }[state.status], n0(rows.length), 0, state.status === "all" ? n0(rows.filter((r) => r.active).length) + " running now" : state.status === "active" ? "running now" : "paused or ended"], ["Spend", inrC(t.spend), 0, inr(t.spend)], ["Impressions", inrC(t.impressions).replace("₹", ""), 0, n0(t.reach) + " people reached"], ["Link clicks", n0(t.linkClicks), 0, pc(t.linkCtr) + " click-through"]].map(kpi).join("")}</div></div>
    <div class="kgrp b"><div class="kh"><i class="tag mom">Momence</i>Results · leads who signed up ${RL}</div><div class="kr funnel">${[
      ["Leads", n0(t.bLeads), "leads", t.cplB ? inr(t.cplB) + " per lead" : ""], ["Trials", n0(t.bTrials), "trials", rate(t.bTrials, t.bLeads)], ["Converted", n0(t.bConv), "conv", rate(t.bConv, t.bTrials)],
      ["Revenue", inrC(t.bRev), "conv", t.cac ? "CAC " + inr(t.cac) : ""], ["ROAS", roas(t.roas), 0, t.roas ? (t.roas >= 1 ? "paying back" : "not yet paid back") : "", t.roas ? (t.roas >= 1 ? "good" : "bad") : ""]].map(kpi).join("")}</div></div>${recon(t)}`;
  const head = `<thead><tr class="grp"><th class="l ad"></th><th colspan="${COLS.filter((c) => !c.b && !c.l).length}" class="l"><i class="tag meta">Meta</i>${RL}</th><th colspan="${COLS.filter((c) => c.b).length}" class="l b"><i class="tag mom">Momence</i>leads who signed up ${RL}</th></tr><tr>${COLS.map((c) => `<th class="${c.l ? "l ad" : ""}${c.b ? " b" : ""}${sk === c.k ? " on" : ""}" data-k="${c.k}"${c.t ? ` title="${esc(c.t)}"` : ""}>${c.h}${c.t ? '<i class="q">?</i>' : ""}${sk === c.k ? (sd > 0 ? " ↑" : " ↓") : ""}</th>`).join("")}</tr></thead>`;
  const body = rows.map((r) => {
    const old = state.prev.get(r.id);
    return `<tr>${COLS.map((c) => {
      if (c.k === "name") return `<td class="l ad"><div class="adc"><button class="t${r.video ? " v" : ""}" data-id="${esc(r.id)}" data-v="${r.video ? 1 : 0}" data-img="${esc(r.thumb)}" style="background-image:url('${esc(r.thumb)}')" aria-label="Preview creative"></button><div><b>${esc(r.name)}</b><small>${esc(r.campaign)} › ${esc(r.adset)}</small>${state.status !== "active" ? `<span class="st ${r.active ? "on" : "off"}">${r.active ? "Active" : esc(STATUS_L[r.status] || "Inactive")}</span>` : ""}</div></div></td>`;
      const v = r[c.k], o = old && old[c.k], fl = old && v != null && o != null && v !== o ? (v > o ? " flash-up" : " flash-dn") : "";
      const dd = c.d && v ? ` data-dd="${c.d}" data-ad="${esc(r.id)}" tabindex="0"` : "";
      return `<td class="${(fl + (c.b ? " b" : "") + (dd ? " link" : "")).trim()}"${dd}>${c.f(v)}</td>`;
    }).join("")}</tr>`;
  }).join("");
  const foot = `<tfoot><tr>${COLS.map((c) => c.k === "name" ? `<td class="l ad">Total · ${rows.length} ads</td>` : `<td class="${c.b ? "b" : ""}${c.d && t[c.k] ? " link" : ""}"${c.d && t[c.k] ? ` data-dd="${c.d}" data-ad="*" tabindex="0"` : ""}>${c.f(t[c.k])}</td>`).join("")}</tr></tfoot>`;
  const sc = $(".scroll"), top = sc.scrollTop, left = sc.scrollLeft;
  $("#tbl").innerHTML = head + `<tbody>${body || `<tr><td class="l muted" colspan="${COLS.length}">No active ads match.</td></tr>`}</tbody>` + foot;
  sc.scrollTop = top; sc.scrollLeft = left;
  state.prev = new Map(d.rows.map((r) => [r.id, r]));
  state.shown = rows;
  $("#note").innerHTML = `<b>Meta lead events</b> are what Meta's pixel reports; one person can fire several. <b>Leads</b> are unique people traced from the website to this ad by its ad id, ${state.basis === "mom" ? "counted only when Momence has them as a website lead (the main dashboard's default Count: Momence)" : "every sign-up, whether or not Momence has it"}. Every number uses one period: Meta spend and delivery for the period, leads who signed up in it, and conversions by its last day, the same rules as the main dashboard, so pick the same period and Count setting there to compare. The main dashboard takes Meta spend from the Creative Performance sheet, which can lag a few days behind the live figures here. Leads that only carried campaign names (no ad id) aren't assigned to an ad here, as in the main dashboard. ${SNAP && SNAP.__live ? "Leads read live from Supabase" : "Live leads unavailable: showing the bundled snapshot"}; Momence sales and visits sync every 3 hours. Tap any green number for the people behind it.`;
  tick();
}
const STATUS_L = { PAUSED: "Paused", CAMPAIGN_PAUSED: "Campaign paused", ADSET_PAUSED: "Ad set paused", ARCHIVED: "Archived", DELETED: "Deleted", WITH_ISSUES: "Has issues", DISAPPROVED: "Disapproved", IN_PROCESS: "Processing", PENDING_REVIEW: "In review" };
const cityOf = (r) => (/\bBLR|BLR_|^BLR/i.test(r.campaign) ? "BLR" : /MUM/i.test(r.campaign) ? "MUM" : "");
// Campaign and ad set pickers list what the current status, city (and campaign) leave
function fillOptions() {
  const rows = (state.raw && state.raw.rows) || [], opts = (el, list, val, all) => { el.innerHTML = `<option value="">${all}</option>` + list.map((x) => `<option${x === val ? " selected" : ""}>${esc(x)}</option>`).join(""); };
  const inCity = rows.filter((r) => !state.city || cityOf(r) === state.city), camps = [...new Set(inCity.map((r) => r.campaign))].sort();
  if (!camps.includes(state.camp)) state.camp = "";
  const sets = [...new Set(inCity.filter((r) => !state.camp || r.campaign === state.camp).map((r) => r.adset))].sort();
  if (!sets.includes(state.set)) state.set = "";
  opts($("#camp"), camps, state.camp, `All campaigns (${camps.length})`); opts($("#set"), sets, state.set, `All ad sets (${sets.length})`);
}
function recon(t) {
  const m = appSpend(); if (!m) return "";
  const thr = m.through ? new Date(m.through + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : "";
  const filtered = state.status !== "all" || state.city || state.camp || state.set || state.fmt || state.show || state.q;
  return `<div class="recon"><b>Main dashboard spend, ${esc(RLABEL())}: ${inrC(m.meta + m.google)}</b>
    <span>= Meta ${inrC(m.meta)} <small>(${APP.M_SPEND_SOURCE === "Meta" ? "from Meta" : "Creative Performance sheet"}${thr ? ", up to " + thr : ""})</small> + Google ${inrC(m.google)}</span>
    <span>This page: Meta ${inrC(t.spend)} <small>(live from Ads Manager${filtered ? ", for the ads and filters shown" : ""}; Google isn't included)</small></span></div>`;
}
const kpi = ([l, v, dd, sub, tone]) => `<div class="kpi${dd ? " link" : ""}${tone ? " " + tone : ""}"${dd ? ` data-dd="${dd}" data-ad="*" tabindex="0"` : ""}><span>${l}</span><b>${v}</b>${sub ? `<em>${sub}</em>` : ""}</div>`;

// ---- drill-down: the leads behind a number, with trial and every purchase ----
const WHY = { qualifies: "Counts", "intro offer": "Intro offer, doesn't count", "money credits": "Money credits, doesn't count", retail: "Retail, doesn't count", "zero value": "Free, doesn't count", "not paid": "Not paid" };
const fd = (ms) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const after = (dt, n) => fd(dt + n * 864e5) + ` <span class="muted">(day ${n})</span>`;
function drill(kind, adId) {
  const ids = adId === "*" ? new Set((state.shown || []).map((r) => r.id)) : new Set([adId]);
  const ad = adId === "*" ? null : state.data.rows.find((r) => r.id === adId);
  let ls = [...ids].flatMap(leadsOf);
  if (kind === "trials") ls = ls.filter((l) => l.trial);
  if (kind === "conv") ls = ls.filter((l) => l.conv);
  ls.sort((a, b) => b.rev - a.rev || b.date - a.date);
  const s = outcome(ls), title = { leads: "Leads", trials: "Leads who did a trial", conv: "Converted members" }[kind];
  const adName = (id) => (state.data.rows.find((r) => r.id === id) || {}).name || id;
  const rowsHTML = ls.map((l) => {
    const buys = l.purchases.length ? `<table class="buys"><tbody>${l.purchases.map((p) => `<tr class="${p[3] === "qualifies" ? "" : "muted"}"><td>${esc(new Date(p[0] + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }))}</td><td class="l">${esc(p[1])}</td><td>${inr(p[2])}</td><td class="l sm">${esc(WHY[p[3]] || p[3])}</td></tr>`).join("")}</tbody></table>` : `<span class="muted">No purchases</span>`;
    return `<tr><td class="l"><b>${esc(l.name || "Name not loaded")}</b>${l.cls ? `<small>${esc(l.cls)}</small>` : ""}${adId === "*" ? `<small>${esc(adName(l.ad))}</small>` : ""}</td>
      <td class="l">${esc(STUDIOS[l.studio] || l.studio)}</td><td>${fd(l.date)}${l.repeat > 1 ? `<small>${l.repeat} sign-ups</small>` : ""}</td>
      <td class="l">${esc(l.stage || "No Momence stage")}${l.momence ? "" : `<small>Not a Momence website lead</small>`}</td>
      <td>${l.trial ? after(l.date, l.td) : l.known ? '<span class="muted">No visit</span>' : '<span class="muted">Visits not loaded</span>'}</td>
      <td>${l.conv ? after(l.date, l.cd) : "–"}${l.conv && l.first ? `<small>${esc(l.first)}</small>` : ""}</td>
      <td>${l.conv ? `<b>${inrC(l.rev)}</b><small>${l.buys} qualifying</small>` : "–"}</td>
      <td class="l">${buys}</td></tr>`;
  }).join("");
  const lb = $("#lb");
  lb.innerHTML = `<div class="dd" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button class="x" aria-label="Close">×</button>
    <div class="dd-h"><div class="muted sm">${ad ? esc(ad.campaign + " › " + ad.adset) : "All active ads shown"}</div><h2>${esc(title)} · ${ad ? esc(ad.name) : "every active ad"}</h2>
    <div class="dd-s"><span><b>${n0(s.bLeads)}</b> ${kind === "leads" ? "leads" : "people"}</span><span><b>${n0(s.bTrials)}</b> trials</span><span><b>${n0(s.bConv)}</b> converted</span><span><b>${inrC(s.bRev)}</b> revenue</span>${ad ? `<span><b>${inr(ad.spend)}</b> spend ${esc(RLABEL())}</span>` : ""}</div></div>
    <div class="dd-b"><table class="ddt"><thead><tr><th class="l">Person</th><th class="l">Studio</th><th>Signed up</th><th class="l">Momence stage</th><th>First trial</th><th>Converted</th><th>Revenue</th><th class="l">Purchases since sign-up</th></tr></thead><tbody>${rowsHTML || `<tr><td colspan="8" class="l muted">Nobody here.</td></tr>`}</tbody></table></div></div>`;
  lb.hidden = false; lb.querySelector(".x").focus();
}

function tick() {
  if (!state.at) return;
  const s = Math.round((Date.now() - state.at) / 1000), st = $("#stat");
  if (st.classList.contains("live")) st.innerHTML = `<i class="dot"></i>Live · updated ${s < 60 ? s + "s" : Math.floor(s / 60) + "m"} ago`;
}
function schedule() { clearInterval(state.timer); state.timer = setInterval(() => { if (!document.hidden && $("#lb").hidden && !hvFor) load(false); }, POLL_MS); }
function closeLb() { const lb = $("#lb"); lb.hidden = true; lb.innerHTML = ""; }

function reload() { state.prev = new Map(); $("#stat").className = "stat"; $("#stat").innerHTML = '<i class="dot"></i>Loading…'; load(false); schedule(); }
$("#range").addEventListener("change", (e) => {
  state.range = e.target.value; $("#customF").hidden = state.range !== "custom";
  if (state.range === "custom") { const [a, b] = win(); $("#from").value = state.from = state.from || isoD(a); $("#to").value = state.to = state.to || isoD(b); }
  reload();
});
["from", "to"].forEach((k) => $("#" + k).addEventListener("change", (e) => { state[k] = e.target.value; if (state.from && state.to) reload(); }));
$("#status").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (!b) return; state.status = b.dataset.s; state.camp = state.set = ""; document.querySelectorAll("#status button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); reload(); });
["city", "camp", "set", "fmt", "show"].forEach((k) => $("#" + k).addEventListener("change", (e) => { state[k] = e.target.value; if (k === "camp") state.set = ""; if (k === "city") state.camp = state.set = ""; fillOptions(); draw(); }));
$("#reset").addEventListener("click", () => { Object.assign(state, { city: "", camp: "", set: "", fmt: "", show: "", q: "" }); $("#q").value = ""; ["city", "fmt", "show"].forEach((k) => ($("#" + k).value = "")); fillOptions(); draw(); });
$("#basis").addEventListener("click", (e) => { const b = e.target.closest("[data-b]"); if (!b) return; state.basis = b.dataset.b; state.prev = new Map(); document.querySelectorAll("#basis button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); rebuild(); });
$("#cols").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (!b) return; state.cols = b.dataset.c; document.querySelectorAll("#cols button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); draw(); });
$("#q").addEventListener("input", (e) => { state.q = e.target.value; draw(); });
$("#refresh").addEventListener("click", () => { load(true); schedule(); });
function onActivate(e) {
  const th = e.target.closest("th[data-k]"); if (th) { const k = th.dataset.k; state.sort = [k, state.sort[0] === k ? -state.sort[1] : k === "name" ? 1 : -1]; draw(); return; }
  const dd = e.target.closest("[data-dd]"); if (dd) { drill(dd.dataset.dd, dd.dataset.ad); return; }
  const t = e.target.closest(".t"); if (!t) return;
  const lb = $("#lb");
  lb.innerHTML = `<button class="x" aria-label="Close">×</button>` + (t.dataset.v === "1" ? `<video src="/api/video/${esc(t.dataset.id)}" poster="${esc(t.dataset.img)}" controls autoplay playsinline></video><div class="m" hidden>Couldn't play this video here.</div>` : `<img src="${esc(t.dataset.img)}" alt="">`);
  const v = lb.querySelector("video"); if (v) v.addEventListener("error", () => { lb.querySelector(".m").hidden = false; });
  lb.hidden = false;
}
$("#tbl").addEventListener("click", onActivate);
$("#kpis").addEventListener("click", onActivate);
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-dd]")) { e.preventDefault(); onActivate(e); } });
$("#lb").addEventListener("click", (e) => { if (e.target.closest(".x") || e.target.id === "lb") closeLb(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#lb").hidden) closeLb(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - state.at > POLL_MS) load(false); });
// ---- hover preview: enlarge the creative and play videos muted beside the thumbnail ----
let hvT = null, hvFor = null;
function hideHv() { clearTimeout(hvT); hvFor = null; const hv = $("#hv"); hv.hidden = true; hv.innerHTML = ""; }
function placeHv(el) {
  const hv = $("#hv"), r = el.getBoundingClientRect(), w = hv.offsetWidth, h = hv.offsetHeight;
  let x = r.right + 12, y = r.top + r.height / 2 - h / 2;
  if (x + w > innerWidth - 8) x = r.left - w - 12;
  hv.style.left = Math.max(8, x) + "px"; hv.style.top = Math.min(Math.max(8, y), innerHeight - h - 8) + "px";
}
function showHv(el) {
  const hv = $("#hv"), row = state.data && state.data.rows.find((r) => r.id === el.dataset.id);
  hv.innerHTML = (el.dataset.v === "1"
    ? `<video src="/api/video/${esc(el.dataset.id)}" poster="${esc(el.dataset.img)}" autoplay muted loop playsinline></video><i class="hv-tag">Loading video…</i>`
    : `<img src="${esc(el.dataset.img)}" alt="">`) + (row ? `<div class="hv-cap"><b>${esc(row.name)}</b><span>${esc(row.adset)}</span></div>` : "");
  hv.hidden = false;
  const v = hv.querySelector("video"), tag = hv.querySelector(".hv-tag");
  if (v) { v.addEventListener("playing", () => tag && tag.remove(), { once: true }); v.addEventListener("error", () => { if (tag) tag.textContent = "Preview unavailable"; }, { once: true }); v.addEventListener("loadedmetadata", () => placeHv(el)); }
  const img = hv.querySelector("img"); if (img) img.addEventListener("load", () => placeHv(el));
  placeHv(el);
}
$("#tbl").addEventListener("mouseover", (e) => {
  const el = e.target.closest(".t"); if (!el || el === hvFor) return;
  hideHv(); hvFor = el; hvT = setTimeout(() => { if (hvFor === el && $("#lb").hidden) showHv(el); }, 200);
});
$("#tbl").addEventListener("mouseout", (e) => { const el = e.target.closest(".t"); if (el && !el.contains(e.relatedTarget)) hideHv(); });
$(".scroll").addEventListener("scroll", hideHv, { passive: true });
$("#tbl").addEventListener("click", hideHv, true);

setInterval(tick, 1000);
load(false); schedule();
setTimeout(() => fetch("/api/meta-sync", { method: "POST" }).catch(() => {}), 3000);
