// Live active-ads tracker: polls /api/live-ads and redraws the table, flashing cells that changed.
import "./live.css";

const POLL_MS = 60000;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n0 = (v) => (v == null || !isFinite(v) ? "–" : Math.round(v).toLocaleString("en-IN"));
const inr = (v) => (v == null || !isFinite(v) || v === 0 ? "–" : "₹" + Math.round(v).toLocaleString("en-IN"));
const inr2 = (v) => (v == null || !isFinite(v) || v === 0 ? "–" : "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
const pc = (v) => (v == null || !isFinite(v) ? "–" : v.toFixed(2) + "%");
const pr = (v) => (v == null || !isFinite(v) ? "–" : (v * 100).toFixed(1) + "%");
const dec = (v) => (!v ? "–" : v.toFixed(2));

const COLS = [
  { k: "name", h: "Ad", l: true },
  { k: "spend", h: "Spend", f: inr, sum: true },
  { k: "budget", h: "Daily budget", f: inr },
  { k: "impressions", h: "Impr.", f: n0, sum: true },
  { k: "reach", h: "Reach", f: n0, sum: true },
  { k: "frequency", h: "Freq.", f: dec },
  { k: "cpm", h: "CPM", f: inr2 },
  { k: "clicks", h: "Clicks", f: n0, sum: true },
  { k: "linkClicks", h: "Link clicks", f: n0, sum: true },
  { k: "linkCtr", h: "Link CTR", f: pc },
  { k: "cpc", h: "CPC", f: inr2 },
  { k: "lpv", h: "LP views", f: n0, sum: true },
  { k: "lpvRate", h: "Click → LPV", f: pr },
  { k: "videoViews", h: "Video views", f: n0, sum: true },
  { k: "leads", h: "Leads", f: n0, sum: true },
  { k: "leadRate", h: "LPV → lead", f: pr },
  { k: "cpl", h: "CPL (Meta)", f: inr },
  { k: "lifeSpend", h: "Lifetime spend", f: inr, sum: true, b: true },
  { k: "bLeads", h: "Momence leads", f: n0, sum: true, b: true },
  { k: "bTrials", h: "Trials done", f: n0, sum: true, b: true },
  { k: "trialRate", h: "Trial rate", f: pr, b: true },
  { k: "bConv", h: "Converted", f: n0, sum: true, b: true },
  { k: "convRate", h: "Lead → member", f: pr, b: true },
  { k: "bRev", h: "Revenue (LTV)", f: inr, sum: true, b: true },
  { k: "ltv", h: "LTV / member", f: inr, b: true },
  { k: "cpt", h: "Cost / trial", f: inr, b: true },
  { k: "cac", h: "CAC", f: inr, b: true },
  { k: "roas", h: "ROAS", f: (v) => (v ? v.toFixed(2) + "×" : "–"), b: true }
];

// ---- Backend outcomes: sign-ups from Supabase traced to each Meta ad, with Momence trials, purchases and revenue ----
let SNAP = null;
async function loadSnap() {
  try { const r = await fetch("/api/leads", { cache: "no-store" }); if (r.ok) { SNAP = await r.json(); SNAP.__live = true; return; } } catch { /* fall back */ }
  if (!SNAP) await new Promise((res) => { const sc = document.createElement("script"); sc.src = "/legacy/data_leads.js"; sc.onload = () => { try { SNAP = (0, eval)("SNAP"); } catch { /* none */ } res(); }; sc.onerror = res; document.head.appendChild(sc); });
}
function rangeStart(range) {
  const now = new Date(), d0 = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  if (range === "today") return [d0, d0];
  if (range === "yesterday") { const y = new Date(d0 - 864e5); return [y, y]; }
  if (range === "last_7d") return [new Date(d0 - 7 * 864e5), new Date(d0 - 864e5)];
  if (range === "last_30d") return [new Date(d0 - 30 * 864e5), new Date(d0 - 864e5)];
  return [new Date(0), d0];
}
// Per ad: outcomes of leads whose first sign-up fell in the range (Meta's last_7d/last_30d exclude today, so these do too)
function outcomes(rows, range) {
  const out = new Map(); if (!SNAP || !SNAP.r) return out;
  const byName = new Map(rows.map((r) => [r.name.toLowerCase() + "|" + r.adset.toLowerCase(), r.id])), byAdName = new Map();
  for (const r of rows) { const k = r.name.toLowerCase(); byAdName.set(k, byAdName.has(k) ? null : r.id); }
  const ids = new Set(rows.map((r) => r.id)), [a, b] = rangeStart(range), atMonth = new Date(SNAP.at || Date.now()).getMonth() + 1;
  SNAP.r.split(" ").forEach((line, i) => {
    const m = line.match(/^(\d\d)(\d\d)[A-Z]M([mu])([^.]*)/); if (!m) return;
    const mo = +m[1], yr = mo >= 9 && atMonth < 9 ? 2025 : 2026, d = new Date(Date.UTC(yr, mo - 1, +m[2]));
    let id = null;
    if (m[3] === "m") id = "12025" + m[4] + "0493";
    else { const [, t, ad] = ((SNAP.u || [])[+m[4]] || "").slice(2).split("|"); if (/^\d{15,}$/.test(ad || "")) id = ad; else if (ad) id = byName.get(ad.toLowerCase() + "|" + (t || "").toLowerCase()) || byAdName.get(ad.toLowerCase()) || null; }
    if (!id || !ids.has(id)) return;
    const o = (SNAP.o || [])[i]; if (!o) return;
    const ms = o[6] || ""; if (!(ms === "w" || ms === "h" || ms === "p" || o[8])) return; // Momence website leads, as the main dashboard counts by default
    const stage = String(o[7] || ""), sold = /^Membership Sold/i.test(stage), tried = sold || /^(Trial Completed|Post Trial)/i.test(stage);
    const s = out.get(id) || { bLeads: 0, bTrials: 0, bKnown: 0, bConv: 0, bRev: 0 };
    s.bLeads++; if (o[0] != null || tried) s.bKnown++;
    if ((o[0] != null && o[0] >= 0) || tried) s.bTrials++;
    if (o[1] > 0 || sold) { s.bConv++; s.bRev += o[2] || 0; }
    out.set(id, s);
  });
  return out;
}
function withOutcomes(rows, range) {
  const oc = outcomes(rows, range);
  return rows.map((r) => { const s = oc.get(r.id) || { bLeads: 0, bTrials: 0, bKnown: 0, bConv: 0, bRev: 0 }; return Object.assign({}, r, s, derive(r.lifeSpend || r.spend, s)); });
}
function derive(spend, s) { return { trialRate: s.bKnown ? s.bTrials / s.bKnown : null, convRate: s.bLeads ? s.bConv / s.bLeads : null, ltv: s.bConv ? s.bRev / s.bConv : null, cpt: s.bTrials ? spend / s.bTrials : null, cac: s.bConv ? spend / s.bConv : null, roas: spend ? s.bRev / spend : null }; }

const state = { range: "today", q: "", sort: ["spend", -1], data: null, prev: new Map(), at: 0, timer: null };

async function load(fresh) {
  const st = $("#stat");
  try {
    const r = await fetch(`/api/live-ads?range=${state.range}${fresh ? "&fresh=1" : ""}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "server " + r.status);
    if (!SNAP || fresh) await loadSnap();
    j.rows = withOutcomes(j.rows, j.range);
    state.data = j; state.at = Date.parse(j.at) || Date.now();
    st.className = "stat live"; draw();
  } catch (e) {
    st.className = "stat err"; st.innerHTML = `<i class="dot"></i>${esc(e.message)}`;
    if (!state.data) $("#tbl").innerHTML = `<tbody><tr><td class="err-box l">Couldn't load live ads: ${esc(e.message)}</td></tr></tbody>`;
  }
}

function totals(rows) {
  const t = {}; for (const c of COLS) if (c.sum) t[c.k] = rows.reduce((s, r) => s + (r[c.k] || 0), 0);
  t.budget = rows.reduce((s, r) => s + (r.budget || 0), 0);
  t.frequency = t.reach ? t.impressions / t.reach : 0; t.cpm = t.impressions ? (t.spend / t.impressions) * 1000 : 0;
  t.linkCtr = t.impressions ? (t.linkClicks / t.impressions) * 100 : null; t.cpc = t.clicks ? t.spend / t.clicks : 0;
  t.bKnown = rows.reduce((s, r) => s + (r.bKnown || 0), 0); Object.assign(t, derive(t.lifeSpend || t.spend, t));
  t.lpvRate = t.linkClicks ? t.lpv / t.linkClicks : null; t.leadRate = t.lpv ? t.leads / t.lpv : null; t.cpl = t.leads ? t.spend / t.leads : null;
  return t;
}

function draw() {
  const d = state.data; if (!d) return;
  const q = state.q.toLowerCase();
  let rows = d.rows.filter((r) => !q || (r.name + " " + r.adset + " " + r.campaign).toLowerCase().includes(q));
  const [sk, sd] = state.sort;
  rows.sort((a, b) => { const x = a[sk] ?? -Infinity, y = b[sk] ?? -Infinity; return (typeof x === "string" ? x.localeCompare(y) : x - y) * sd; });
  const t = totals(rows);
  $("#kpis").innerHTML = [["Active ads", n0(rows.length)], ["Spend", inr(t.spend)], ["Impressions", n0(t.impressions)], ["Link clicks", n0(t.linkClicks)], ["Link CTR", pc(t.linkCtr)], ["LP views", n0(t.lpv)], ["Meta leads", n0(t.leads)], ["Sign-ups", n0(t.bLeads)], ["Trials done", n0(t.bTrials)], ["Converted", n0(t.bConv)], ["Revenue (LTV)", inr(t.bRev)], ["CAC", inr(t.cac)], ["ROAS", t.roas ? t.roas.toFixed(2) + "×" : "–"]]
    .map(([l, v]) => `<div class="kpi"><span>${l}</span><b>${v}</b></div>`).join("");
  const head = `<thead><tr>${COLS.map((c) => `<th class="${c.l ? "l ad" : ""}${c.b ? " b" : ""}${sk === c.k ? " on" : ""}" data-k="${c.k}">${c.h}${sk === c.k ? (sd > 0 ? " ↑" : " ↓") : ""}</th>`).join("")}</tr></thead>`;
  const body = rows.map((r) => {
    const old = state.prev.get(r.id);
    return `<tr>${COLS.map((c) => {
      if (c.k === "name") return `<td class="l ad"><div class="adc"><button class="t${r.video ? " v" : ""}" data-id="${esc(r.id)}" data-v="${r.video ? 1 : 0}" data-img="${esc(r.thumb)}" style="background-image:url('${esc(r.thumb)}')" aria-label="Preview creative"></button><div><b>${esc(r.name)}</b><small>${esc(r.campaign)} › ${esc(r.adset)}</small></div></div></td>`;
      const v = r[c.k], o = old && old[c.k], fl = old && v != null && o != null && v !== o ? (v > o ? " flash-up" : " flash-dn") : "";
      return `<td class="${(fl + (c.b ? " b" : "")).trim()}">${c.f(v)}</td>`;
    }).join("")}</tr>`;
  }).join("");
  const foot = `<tfoot><tr>${COLS.map((c) => c.k === "name" ? `<td class="l ad">Total · ${rows.length} ads</td>` : `<td>${c.f(t[c.k])}</td>`).join("")}</tr></tfoot>`;
  const sc = $(".scroll"), top = sc.scrollTop, left = sc.scrollLeft;
  $("#tbl").innerHTML = head + `<tbody>${body || `<tr><td class="l muted" colspan="${COLS.length}">No active ads match.</td></tr>`}</tbody>` + foot;
  sc.scrollTop = top; sc.scrollLeft = left;
  state.prev = new Map(d.rows.map((r) => [r.id, r]));
  $("#note").textContent = "Meta Ads Manager figures for every ad with status Active; Meta leads are Meta-reported. Shaded columns are from the website backend and Momence" + (SNAP && SNAP.__live ? "" : " (bundled snapshot, live leads unavailable)") + ": every Momence-matched website lead each ad has brought since launch (all time, not the date switch), trials completed (a Momence visit or a Trial Completed / Membership Sold stage), members who bought, and their revenue to date (LTV). Cost per trial, CAC and ROAS use lifetime spend. Refreshes every minute; Meta itself can lag by up to ~15 minutes.";
  tick();
}

function tick() {
  if (!state.at) return;
  const s = Math.round((Date.now() - state.at) / 1000), st = $("#stat");
  if (st.classList.contains("live")) st.innerHTML = `<i class="dot"></i>Live · updated ${s < 60 ? s + "s" : Math.floor(s / 60) + "m"} ago`;
}

function schedule() { clearInterval(state.timer); state.timer = setInterval(() => { if (!document.hidden) load(false); }, POLL_MS); }

$("#range").addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (!b) return; state.range = b.dataset.r; state.prev = new Map(); document.querySelectorAll("#range button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); $("#stat").className = "stat"; $("#stat").innerHTML = '<i class="dot"></i>Loading…'; load(false); schedule(); });
$("#q").addEventListener("input", (e) => { state.q = e.target.value; draw(); });
$("#refresh").addEventListener("click", () => { load(true); schedule(); });
$("#tbl").addEventListener("click", (e) => {
  const th = e.target.closest("th[data-k]"); if (th) { const k = th.dataset.k; state.sort = [k, state.sort[0] === k ? -state.sort[1] : k === "name" ? 1 : -1]; draw(); return; }
  const t = e.target.closest(".t"); if (!t) return;
  const lb = $("#lb");
  lb.innerHTML = `<button class="x" aria-label="Close">×</button>` + (t.dataset.v === "1" ? `<video src="/api/video/${esc(t.dataset.id)}" poster="${esc(t.dataset.img)}" controls autoplay playsinline></video><div class="m" hidden>Couldn't play this video here.</div>` : `<img src="${esc(t.dataset.img)}" alt="">`);
  const v = lb.querySelector("video"); if (v) v.addEventListener("error", () => { lb.querySelector(".m").hidden = false; });
  lb.hidden = false;
});
$("#lb").addEventListener("click", (e) => { if (e.target.closest(".x") || e.target.id === "lb") { const lb = $("#lb"); lb.hidden = true; lb.innerHTML = ""; } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#lb").hidden) { $("#lb").hidden = true; $("#lb").innerHTML = ""; } });
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - state.at > POLL_MS) load(false); });
setInterval(tick, 1000);
load(true); schedule();
