// Entry point: styles, export libraries, and the platform layer the dashboard runs on
// (file downloads, live leads from the server, Meta spend from the public Google Sheet).
import "./styles.css";
import Papa from "papaparse";

// Excel and PDF libraries load the first time someone exports, so the page opens fast
let libs = null;
window.__loadExportLibs = () => (libs ||= Promise.all([import("jspdf"), import("jspdf-autotable"), import("xlsx-js-style")]).then(([pdf, at, x]) => {
  const jsPDF = pdf.jsPDF || pdf.default.jsPDF;
  (at.applyPlugin || at.default.applyPlugin)(jsPDF);
  window.jspdf = { jsPDF };
  window.XLSX = x.default || x;
}).catch((e) => { libs = null; throw e; }));

const REFRESH_MS = Number(import.meta.env.VITE_REFRESH_MS || 120000);

// ---- Meta spend from the "Creative Performance v2" tab, fetched through the server as CSV ----
async function loadMetaSpend() {
  const res = await fetch("/api/sheets/meta-creative?fresh=1", { cache: "no-store" });
  if (!res.ok) throw new Error((await res.text()) || "sheet " + res.status);
  const { data } = Papa.parse(await res.text(), { header: true, skipEmptyLines: true });
  const num = (v) => { const n = parseFloat(String(v || "").replace(/,/g, "")); return isFinite(n) ? n : 0; };
  const best = {};
  for (const r of data) {
    if (!/meta/i.test(r.platform || "") || !/^\d{15,}$/.test(r.ad_id || "")) continue;
    const prev = best[r.ad_id];
    if (!prev || String(r.period_end) > String(prev.period_end)) best[r.ad_id] = r;
  }
  const ids = Object.keys(best);
  if (!ids.length) throw new Error("no Meta rows in the sheet");
  // Replace the bundled figures in place, so every table reads the sheet's numbers
  /* global M_SPEND */
  if (typeof M_SPEND === "undefined") throw new Error("bundled spend data missing");
  for (const k of Object.keys(M_SPEND)) delete M_SPEND[k];
  let through = "";
  for (const id of ids) {
    const r = best[id];
    M_SPEND[id] = [Math.round(num(r.spend)), num(r.impressions), num(r.clicks), num(r.link_clicks), num(r.landing_page_views), num(r.leads), r.first_active_date || "", r.last_active_date || ""];
    if (String(r.period_end) > through) through = String(r.period_end);
  }
  return { ads: ids.length, through };
}

// ---- downloads ----
const downloads = {
  async save({ filename, data }) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime(filename) });
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true };
  }
};
function mime(n) {
  if (/\.xlsx$/i.test(n)) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (/\.pdf$/i.test(n)) return "application/pdf";
  if (/\.csv$/i.test(n)) return "text/csv;charset=utf-8";
  if (/\.html?$/i.test(n)) return "text/html;charset=utf-8";
  return "application/octet-stream";
}

// ---- live leads: the server runs the attribution query against Supabase ----
let spendReady = null;
let firstLoad = true; // first fetch after page load skips the server cache
async function fetchLeads() {
  if (spendReady) await spendReady.catch(() => null);
  const url = firstLoad ? "/api/leads?fresh=1" : "/api/leads";
  firstLoad = false;
  const res = await fetch(url, { cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(body.error || "leads " + res.status); e.code = body.code || "server"; throw e; }
  return body;
}
const mcp = {
  watchTool(_server, _tool, _input, cb, opts = {}) {
    let stop = false;
    const tick = async () => {
      try { const j = await fetchLeads(); if (!stop) cb({ type: "data", result: { payload: j } }); }
      catch (e) { if (!stop) cb({ type: "error", error: { code: e.code || e.message } }); }
    };
    tick();
    const t = setInterval(tick, opts.refetchInterval || REFRESH_MS);
    return () => { stop = true; clearInterval(t); };
  },
  async callTool() { return { payload: await fetchLeads() }; }
};

window.claude = { use: async (name) => (name === "downloads" ? downloads : name === "mcp" ? mcp : null) };

// Spend first, then leads, so the first live draw already has the sheet's figures
spendReady = loadMetaSpend().then((r) => { window.__metaSpend = r; return r; }).catch((e) => { console.warn("Meta spend sheet:", e.message, "- using the bundled figures"); window.__metaSpend = { error: e.message };
  setTimeout(() => { const t = document.getElementById("toast"); if (t) { t.textContent = "Couldn't read the Meta spend sheet, so spend shows the bundled figures"; t.hidden = false; setTimeout(() => { t.hidden = true; }, 5000); } }, 1200); });
