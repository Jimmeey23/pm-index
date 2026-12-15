// Interface layer: top bar, section navigation, theme, density, command palette, card tools, reveal and count-up animations.
(function () {
  if (typeof document === "undefined") return;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const store = { get(k) { try { return localStorage.getItem("p57:" + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem("p57:" + k, v); } catch (e) { /* storage blocked */ } } };
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const toast = (t) => { const el = $("#toast"); if (!el) return; el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 1800); };

  // ---- theme ----
  const root = document.documentElement;
  const sysDark = () => window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const moon = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z" fill="currentColor"/></svg>';
  const sun = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  function setTheme(t, say) {
    if (t) root.setAttribute("data-theme", t); else root.removeAttribute("data-theme");
    store.set("theme", t || "");
    const dark = t ? t === "dark" : sysDark(), b = $("#theme"); if (b) b.innerHTML = dark ? sun : moon;
    if (say) toast(dark ? "Dark theme" : "Light theme");
  }
  setTheme(store.get("theme") || "");
  const toggleTheme = () => { const dark = root.getAttribute("data-theme") ? root.getAttribute("data-theme") === "dark" : sysDark(); setTheme(dark ? "light" : "dark", true); };

  // ---- density ----
  function setDensity(c, say) { document.body.classList.toggle("compact", c); store.set("density", c ? "compact" : ""); if (say) toast(c ? "Compact tables" : "Comfortable tables"); }
  setDensity(store.get("density") === "compact");
  const toggleDensity = () => setDensity(!document.body.classList.contains("compact"), true);

  // ---- top bar shadow, back to top ----
  const tb = $("#topbar"), top = $("#totop");
  const onScroll = () => { const y = window.scrollY || 0; if (tb) tb.classList.toggle("scrolled", y > 8); if (top) top.hidden = y < 900; };
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  if (top) top.onclick = () => window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });

  // ---- section navigation with scroll spy ----
  const links = $$("#snav a"), ink = $("#snav-ink");
  function mark(id) {
    links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + id));
    const on = links.find((a) => a.classList.contains("on"));
    if (on && ink) { ink.style.left = on.offsetLeft + 10 + "px"; ink.style.width = on.offsetWidth - 20 + "px"; const bar = on.parentElement; if (bar && bar.scrollWidth > bar.clientWidth) { const l = on.offsetLeft, r = l + on.offsetWidth; if (l < bar.scrollLeft) bar.scrollLeft = l - 12; else if (r > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = r - bar.clientWidth + 12; } }
  }
  const targets = links.map((a) => document.getElementById(a.getAttribute("href").slice(1))).filter(Boolean);
  function spy() { let cur = targets[0] && targets[0].id; for (const t of targets) { if (t.getBoundingClientRect().top < 170) cur = t.id; } if (cur && cur !== spy.cur) { spy.cur = cur; mark(cur); } }
  window.addEventListener("scroll", spy, { passive: true }); window.addEventListener("resize", () => { spy.cur = null; spy(); }); setTimeout(spy, 50);
  links.forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const t = document.getElementById(a.getAttribute("href").slice(1)); if (t) t.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); }));

  // ---- card tools: collapse and full screen ----
  const icCol = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const icFull = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const cardKey = (c) => (c.querySelector("h2") || {}).textContent || "";
  let collapsed = {}; try { collapsed = JSON.parse(store.get("collapsed") || "{}"); } catch (e) { collapsed = {}; }
  $$("main .card").forEach((c) => {
    const box = document.createElement("div"); box.className = "ctools";
    box.innerHTML = `<button class="c-col" title="Collapse or expand" aria-label="Collapse or expand">${icCol}</button><button class="c-full" title="Full screen" aria-label="Full screen">${icFull}</button>`;
    c.appendChild(box);
    if (collapsed[cardKey(c)]) c.classList.add("collapsed");
    box.querySelector(".c-col").onclick = () => { c.classList.toggle("collapsed"); collapsed[cardKey(c)] = c.classList.contains("collapsed") ? 1 : 0; store.set("collapsed", JSON.stringify(collapsed)); };
    box.querySelector(".c-full").onclick = () => toggleFull(c);
  });
  function toggleFull(c) { const on = !c.classList.contains("full"); $$(".card.full").forEach((x) => x.classList.remove("full")); if (on) { c.classList.remove("collapsed"); c.classList.add("full"); } document.body.classList.toggle("full-open", on); }

  // ---- reveal on scroll ----
  if ("IntersectionObserver" in window && !reduce) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -6% 0px" });
    $$("main .card, main .chap").forEach((c) => { if (c.getBoundingClientRect().top > window.innerHeight) { c.classList.add("rv"); io.observe(c); } });
  }

  // ---- KPI count-up ----
  const last = new Map();
  function countUp() {
    $$("#x-kpis .kpi").forEach((k) => {
      const v = k.querySelector(".kpi-v"); if (!v) return;
      const label = (k.querySelector(".kpi-l") || {}).textContent || "", txt = v.textContent.trim(), prev = last.get(label); last.set(label, txt);
      if (reduce || prev === txt || typeof requestAnimationFrame !== "function") return;
      const m = txt.match(/^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/); if (!m) return;
      const target = parseFloat(m[2].replace(/,/g, "")), dec = (m[2].split(".")[1] || "").length, indian = /,\d{2},/.test(m[2]) || m[1].includes("₹");
      const from = prev && prev.match(/-?[\d,]+(?:\.\d+)?/) ? parseFloat(prev.match(/-?[\d,]+(?:\.\d+)?/)[0].replace(/,/g, "")) : 0;
      const fmt = (n) => n.toLocaleString(indian ? "en-IN" : "en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      const t0 = performance.now(), dur = 700;
      const step = (t) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); if (!v.isConnected) return; v.textContent = m[1] + fmt(from + (target - from) * e) + m[3]; if (p < 1) requestAnimationFrame(step); else v.textContent = txt; };
      requestAnimationFrame(step);
    });
  }
  const kp = $("#x-kpis"); if (kp && "MutationObserver" in window) { new MutationObserver(() => countUp()).observe(kp, { childList: true }); countUp(); }

  // ---- command palette ----
  const pal = $("#pal");
  const setHash = (o) => { let cur = {}; try { cur = JSON.parse(decodeURIComponent(location.hash.slice(1)) || "{}"); } catch (e) { cur = {}; } const n = Object.assign(cur, o); location.hash = encodeURIComponent(JSON.stringify(n)); };
  const go = (id) => { const t = document.getElementById(id); if (t) t.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); };
  const click = (sel) => { const el = $(sel); if (el) el.click(); };
  const ACTIONS = [
    ["Go to", "Overview", () => go("s-overview")], ["Go to", "Leads against Momence", () => go("s-momence")], ["Go to", "Leads by Momence stage", () => go("x-stages")], ["Go to", "Studios and insights", () => go("s-insights")],
    ["Go to", "Every ad", () => go("s-ads")], ["Go to", "Creatives", () => go("s-creatives")], ["Go to", "Campaigns, ad sets and ads", () => go("s-campaigns")], ["Go to", "What converted leads bought", () => go("s-sales")],
    ["Go to", "Google Ads", () => go("s-google")], ["Go to", "Latest leads", () => go("s-leads")],
    ["Period", "All time", () => setHash({ period: "all", from: "", to: "" })], ["Period", "This week", () => setHash({ period: "wk", from: "", to: "" })], ["Period", "Last week", () => setHash({ period: "lw", from: "", to: "" })],
    ["Period", "Last 7 days", () => setHash({ period: "7", from: "", to: "" })], ["Period", "Last 30 days", () => setHash({ period: "30", from: "", to: "" })], ["Period", "Month to date", () => setHash({ period: "mtd", from: "", to: "" })], ["Period", "Last month", () => setHash({ period: "lm", from: "", to: "" })],
    ["Leads", "Count all unique sign-ups", () => setHash({ base: "all" })], ["Leads", "Count only Momence-matched leads", () => setHash({ base: "mom" })],
    ["Studio", "All studios", () => setHash({ studios: [], cities: [] })], ["Studio", "Mumbai only", () => setHash({ studios: [], cities: ["Mumbai"] })], ["Studio", "Bengaluru only", () => setHash({ studios: [], cities: ["Bengaluru"] })],
    ["Studio", "Kemps Corner", () => setHash({ studios: ["K"], cities: [] })], ["Studio", "Bandra", () => setHash({ studios: ["B"], cities: [] })], ["Studio", "Copper + Cloves", () => setHash({ studios: ["C"], cities: [] })],
    ["Actions", "Generate report", () => click("#genreport"), "R"], ["Actions", "Show or hide filters", () => click($("#ftoggle") ? "#ftoggle" : "#fmore"), "F"], ["Actions", "Reset all filters", () => { location.hash = ""; window.dispatchEvent(new HashChangeEvent("hashchange")); }],
    ["Actions", "Search ads", () => { go("s-ads"); setTimeout(() => { const i = $("#adq"); if (i) i.focus(); }, 350); }, "/"],
    ["Actions", "Collapse every section", () => $$("main .card").forEach((c) => c.classList.add("collapsed"))], ["Actions", "Expand every section", () => $$("main .card").forEach((c) => c.classList.remove("collapsed"))],
    ["View", "Switch light or dark", toggleTheme, "T"], ["View", "Switch table density", toggleDensity, "D"], ["View", "Refresh live data", () => click("#refresh")]
  ];
  let palSel = 0, palList = [];
  function openPal() {
    pal.innerHTML = `<div class="pal-c" role="dialog" aria-label="Search and commands"><div class="pal-i"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input id="pal-q" placeholder="Jump to a section, set a period or run a command" autocomplete="off"><kbd>Esc</kbd></div><div class="pal-l" id="pal-l"></div><div class="pal-f"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>↵</kbd> run</span><span><kbd>/</kbd> search ads</span><span><kbd>T</kbd> theme</span><span><kbd>R</kbd> report</span></div></div>`;
    pal.hidden = false; const q = $("#pal-q"); q.focus(); palSel = 0; renderPal("");
    q.oninput = () => { palSel = 0; renderPal(q.value); };
  }
  function renderPal(q) {
    const t = q.trim().toLowerCase(); palList = ACTIONS.filter((a) => !t || (a[0] + " " + a[1]).toLowerCase().includes(t));
    let g = "", h = ""; palList.forEach((a, i) => { if (a[0] !== g) { g = a[0]; h += `<div class="pal-g">${g}</div>`; } h += `<button class="pal-o${i === palSel ? " on" : ""}" data-i="${i}">${a[1]}${a[3] ? `<small><kbd>${a[3]}</kbd></small>` : ""}</button>`; });
    const l = $("#pal-l"); l.innerHTML = h || '<div class="pal-g">Nothing matches</div>';
    const on = l.querySelector(".pal-o.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  const closePal = () => { pal.hidden = true; pal.innerHTML = ""; };
  const runPal = (i) => { const a = palList[i]; closePal(); if (a) a[2](); };
  if (pal) {
    pal.addEventListener("click", (e) => { const o = e.target.closest(".pal-o"); if (o) runPal(+o.dataset.i); else if (e.target === pal) closePal(); });
    pal.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); palSel = (palSel + (e.key === "ArrowDown" ? 1 : -1) + palList.length) % Math.max(1, palList.length); renderPal($("#pal-q").value); }
      else if (e.key === "Enter") { e.preventDefault(); runPal(palSel); } else if (e.key === "Escape") { e.preventDefault(); closePal(); }
    });
  }
  const ck = $("#cmdk"); if (ck) ck.onclick = openPal;
  const tg = $("#theme"); if (tg) tg.onclick = toggleTheme;
  const dn = $("#density"); if (dn) dn.onclick = toggleDensity;

  // ---- keyboard shortcuts ----
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (pal.hidden) openPal(); else closePal(); return; }
    if (e.key === "Escape") { const f = $(".card.full"); if (f) { toggleFull(f); return; } }
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !pal.hidden) return;
    const open = ["#dd", "#rp", "#lb"].some((s) => { const el = $(s); return el && !el.hidden; }); if (open) return;
    const k = e.key.toLowerCase();
    if (k === "/") { e.preventDefault(); go("s-ads"); setTimeout(() => { const i = $("#adq"); if (i) i.focus(); }, 350); }
    else if (k === "t") toggleTheme(); else if (k === "d") toggleDensity(); else if (k === "r") click("#genreport");
    else if (k === "f") { click($("#ftoggle") ? "#ftoggle" : "#fmore"); window.scrollTo({ top: Math.max(0, ($("#x-filters").getBoundingClientRect().top + window.scrollY) - 120), behavior: reduce ? "auto" : "smooth" }); }
  });
})();
