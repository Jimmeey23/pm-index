// Raw leads page: every row from Meta, Google, Supabase (signup_submissions) and Momence, no de-duplication.
import "./leads.css";

const PAGE = 300;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NOTES = {
  meta: "Website sign-ups (Supabase signup_submissions) whose UTM source is Facebook/Instagram or that carry an fbclid. Every submission is a row, repeats included.",
  google: "Website sign-ups (Supabase signup_submissions) with UTM source google or a gclid. Every submission is a row, repeats included.",
  supabase: "Every row of Supabase signup_submissions, from any source.",
  momence: "Every lead in Momence (both hosts), any source. Website sources are 8082 (Mumbai) and 11615 (Bengaluru)."
};
// Dropdown filters per tab: [field, label]. Options and counts come from the loaded rows.
const WEB = [["city", "City"], ["center", "Location"], ["platform", "Platform"], ["class_type", "Class"], ["lead_source", "Lead source"], ["utm_source", "UTM source"], ["utm_medium", "UTM medium"], ["utm_campaign", "Campaign"], ["placement", "Placement"], ["source_form", "Form"], ["webhook_ok", "Sent to Momence"]];
const FILTERS = { meta: WEB, google: WEB, supabase: WEB, momence: [["host", "City"], ["stage", "Stage"], ["source_id", "Source id"], ["website_source", "Website source"]] };
const BLR = /kenkere/i;
const state = { src: (location.hash.slice(1) || "meta"), data: {}, q: "", dups: false, f: {}, from: "", to: "", sort: ["created_at", -1], shown: PAGE };
if (!NOTES[state.src]) state.src = "meta";

const fmt = (k, v) => {
  if (v == null || v === "") return "";
  if (/_at$/.test(k) && typeof v === "string") return new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return v;
};
const ist = (v) => (v ? new Date(new Date(v).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : "");

async function load(src, fresh) {
  $("#stat").textContent = "Loading…";
  const key = localStorage.getItem("p57-admin-key") || "";
  const r = await fetch(`/api/raw-leads?src=${src}${fresh ? "&fresh=1" : ""}`, { headers: key ? { "x-admin-key": key } : {}, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) {
    const k = prompt(j.error || "Admin key");
    if (k) { localStorage.setItem("p57-admin-key", k); return load(src, fresh); }
    throw new Error("Admin key needed");
  }
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  if (src !== "momence") for (const r of j.rows) r.city = !r.center ? null : BLR.test(r.center) ? "Bengaluru" : "Mumbai";
  state.data[src] = j.rows;
  $("#stat").textContent = "Updated " + new Date(j.at).toLocaleTimeString("en-IN");
  tabCounts();
  return j.rows;
}

function rows() {
  const all = state.data[state.src] || [], q = state.q.toLowerCase();
  const f = Object.entries(state.f).filter(([, v]) => v !== "");
  let out = all.filter((r) => f.every(([k, v]) => val(r[k]) === v) && (!state.dups || r.dup_n > 1)
    && (!state.from || ist(r.created_at) >= state.from) && (!state.to || ist(r.created_at) <= state.to)
    && (!q || Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(q))));
  const [k, d] = state.sort;
  out = out.slice().sort((a, b) => { const x = a[k], y = b[k]; if (x == y) return 0; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : -1) * d; });
  return out;
}

const val = (v) => (v == null || v === "" ? "(blank)" : String(v));
const disp = (v) => (v === "true" ? "Yes" : v === "false" ? "No" : v);

// Each dropdown counts rows matching every other filter, so the numbers show what picking it would leave
function drawFilters() {
  const all = state.data[state.src] || [], defs = FILTERS[state.src];
  $("#filters").innerHTML = defs.map(([k, l]) => {
    const keep = state.f; state.f = { ...keep, [k]: "" }; const base = rows(); state.f = keep;
    const c = new Map(); for (const r of base) c.set(val(r[k]), (c.get(val(r[k])) || 0) + 1);
    if (!all.some((r) => r[k] != null && r[k] !== "")) return "";
    const cur = state.f[k] || "", opts = [...c].sort((a, b) => b[1] - a[1]);
    if (cur && !c.has(cur)) opts.push([cur, 0]);
    return `<label class="fl${cur ? " set" : ""}">${esc(l)}<select data-k="${k}"><option value="">All (${base.length.toLocaleString("en-IN")})</option>${opts.map(([v, n]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(disp(v))} (${n.toLocaleString("en-IN")})</option>`).join("")}</select></label>`;
  }).join("");
  const n = Object.values(state.f).filter(Boolean).length + (state.from ? 1 : 0) + (state.to ? 1 : 0);
  $("#fcount").hidden = !n; $("#fcount").textContent = n;
  $("#clear").hidden = !(n || state.q || state.dups);
}

// Totals and splits for the filtered rows
function drawSummary(list) {
  const all = state.data[state.src] || [], people = new Set(list.map((r) => r.phone || r.email || r.id || r.lead_id)).size, dups = list.filter((r) => r.dup_n > 1).length;
  const split = (k) => { const c = new Map(); for (const r of list) c.set(val(r[k]), (c.get(val(r[k])) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([v, n]) => `<li title="${esc(disp(v))}"><span>${esc(disp(v))}</span><b>${n.toLocaleString("en-IN")}</b><i style="width:${list.length ? (n / list.length) * 100 : 0}%"></i></li>`).join(""); };
  const tile = (l, v, s) => `<div class="tile"><span>${l}</span><b>${v.toLocaleString("en-IN")}</b>${s ? `<em>${s}</em>` : ""}</div>`;
  const by = state.src === "momence" ? [["host", "By city"], ["stage", "By stage"]] : [["city", "By city"], ["center", "By location"], [state.src === "supabase" ? "platform" : "utm_campaign", state.src === "supabase" ? "By platform" : "By campaign"]];
  $("#summary").innerHTML = '<div class="kpis">' + tile("Rows", list.length, list.length === all.length ? "all rows" : "of " + all.length.toLocaleString("en-IN")) + tile("People", people, "unique phone/email") + tile("Duplicate rows", dups, list.length ? Math.round((dups / list.length) * 100) + "% of rows" : "")
    + (state.src === "momence" ? tile("Members", list.filter((r) => r.member_id).length, "have a member id") : tile("Sent to Momence", list.filter((r) => r.webhook_ok).length, "webhook ok")) + "</div>"
    + `<div class="splits">${by.map(([k, l]) => `<div class="brk"><h4>${l}</h4><ul>${split(k)}</ul></div>`).join("")}</div>`;
}

function tabCounts() {
  document.querySelectorAll("#tabs button").forEach((b) => {
    const d = state.data[b.dataset.src];
    b.setAttribute("aria-selected", b.dataset.src === state.src);
    b.innerHTML = esc(b.textContent.replace(/\s*\d[\d,]*$/, "")) + (d ? `<i>${d.length.toLocaleString("en-IN")}</i>` : "");
  });
}

function draw() {
  tabCounts();
  $("#note").textContent = NOTES[state.src] + " Highlighted rows share a phone or email with another row (dup = rows for that person, # = which one).";
  const all = state.data[state.src];
  if (!all) { $("#tbl").innerHTML = $("#filters").innerHTML = $("#summary").innerHTML = ""; return; }
  const list = rows(), cols = all.length ? Object.keys(all[0]) : [];
  drawFilters(); drawSummary(list);
  const label = (c) => (c === "dup_n" ? "dup" : c === "dup_i" ? "#" : c.replace(/_/g, " "));
  const [sk, sd] = state.sort;
  const head = "<thead><tr>" + cols.map((c) => `<th data-k="${c}" class="${c === sk ? "on" : ""}" data-dir="${sd > 0 ? "▲" : "▼"}">${esc(label(c))}</th>`).join("") + "</tr></thead>";
  const body = list.slice(0, state.shown).map((r) => `<tr class="${r.dup_n > 1 ? "dup" : ""}">` + cols.map((c) => { const v = esc(fmt(c, r[c])); return `<td class="${c === "dup_n" ? "dn" : ""}" title="${v}">${v}</td>`; }).join("") + "</tr>").join("");
  $("#tbl").innerHTML = head + "<tbody>" + body + "</tbody>";
  $("#more").hidden = list.length <= state.shown;
  $("#more").textContent = `Show more rows (${(list.length - state.shown).toLocaleString("en-IN")} left)`;
}

async function show(src, fresh = false) {
  state.src = src; state.shown = PAGE; state.f = {}; location.hash = src;
  draw();
  if (!state.data[src] || fresh) { try { await load(src, fresh); } catch (e) { $("#stat").textContent = "Error: " + e.message; } }
  if (state.src === src) draw();
}

function csv() {
  const list = rows(); if (!list.length) return;
  const cols = Object.keys(list[0]), q = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = [cols.join(","), ...list.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = `${state.src}-leads-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

$("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.src); });
$("#tbl").addEventListener("click", (e) => { const th = e.target.closest("th"); if (!th) return; const k = th.dataset.k; state.sort = [k, state.sort[0] === k ? -state.sort[1] : (k === "created_at" ? -1 : 1)]; draw(); });
let t; $("#q").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); state.shown = PAGE; draw(); }, 200); });
$("#dups").addEventListener("change", (e) => { state.dups = e.target.checked; state.shown = PAGE; draw(); });
$("#from").addEventListener("change", (e) => { state.from = e.target.value; state.shown = PAGE; draw(); });
$("#to").addEventListener("change", (e) => { state.to = e.target.value; state.shown = PAGE; draw(); });
$("#filters").addEventListener("change", (e) => { const k = e.target.dataset.k; if (k) { state.f[k] = e.target.value; state.shown = PAGE; draw(); } });
$("#ftog").addEventListener("click", () => { const b = $("#ftog"), o = b.getAttribute("aria-expanded") !== "true"; b.setAttribute("aria-expanded", o); $("#fbox").hidden = !o; });
$("#clear").addEventListener("click", () => { state.f = {}; state.q = state.from = state.to = ""; state.dups = false; $("#q").value = $("#from").value = $("#to").value = ""; $("#dups").checked = false; state.shown = PAGE; draw(); });
$("#more").addEventListener("click", () => { state.shown += PAGE * 3; draw(); });
$("#refresh").addEventListener("click", () => show(state.src, true));
$("#csv").addEventListener("click", csv);
show(state.src);
