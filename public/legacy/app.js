/* Physique 57 — ad lead attribution dashboard. Renders from SNAP (snapshot) and, when the viewer's
   Supabase connector is available, from a live query of signup_submissions. */
(function (root) {
  "use strict";
  const PROJECT_ID = "trxouqmmpqzszonlvfhp";
  const STUDIOS = { B: ["Bandra", "Mumbai"], K: ["Kemps Corner", "Mumbai"], C: ["Copper & Cloves", "Bengaluru"], P: ["Plash Pilates", "Bengaluru"], H: ["Kenkere House", "Bengaluru"], X: ["Other", ""] };
  const PLAT = { M: "Meta", G: "Google", O: "Other" };
  const OTHER_LABEL = { "The Ballet School": "The Ballet School (kids)", landing: "Landing page, no UTM", direct: "Direct, no UTM", bengaluru: "Bengaluru page, no UTM", "signup-01": "Signup test page, no UTM", "signup-02": "Signup test page, no UTM" };
  const CTYPE = { V: "Video", S: "Image / carousel" };

  // The live query: dedupes by phone (then email), keeps the first submission, emits the same compact rows as SNAP,
  // and adds each lead's Momence outcome (trial visit, qualifying pack or membership sales) in the same order.
  const LIVE_SQL = `with s as (select *, coalesce(nullif(regexp_replace(coalesce(phone_e164,''),'\\s','','g'),''), lower(nullif(trim(email),'')), id::text) pk from signup_submissions),
r as (select *, row_number() over (partition by pk order by created_at) rn, count(*) over (partition by pk) n, bool_or(member_id is not null) over (partition by pk) mem from s),
x as (select pk, created_at, (created_at at time zone 'Asia/Kolkata')::date d0, first_name, last_name, class_type, to_char(created_at at time zone 'Asia/Kolkata','MMDD') d, case center when 'Supreme HQ, Bandra' then 'B' when 'Kwality House, Kemps Corner' then 'K' when 'The Studio - By Copper & Cloves' then 'C' when 'Plash Pilates' then 'P' when 'Kenkere House' then 'H' else 'X' end c,
 case when lower(coalesce(utm_source,'')) in ('ig','fb','facebook-instagram','{{site_source_name}}','facebook','instagram') then 'M' when lower(coalesce(utm_source,''))='google' or coalesce(gclid,'')<>'' then 'G' when coalesce(fbclid,'')<>'' then 'M' else 'O' end ch,
 coalesce(substring(landing_page from '[?&]ad_id=([0-9]+)'), case when utm_content ~ '^[0-9]{15,}$' then utm_content end) mid,
 case when coalesce(gclid,'')<>'' then left(md5(gclid),10) end gh,
 coalesce(utm_campaign,'')||'|'||coalesce(utm_term,'')||'|'||coalesce(utm_content,'') u, coalesce(utm_source,utm_medium,'direct') os, n, mem from r where rn=1),
y as (select *, case when ch='O' then 'O:'||os else ch||':'||u end uk from x),
ud as (select uk, row_number() over (order by uk)-1 i from (select distinct uk from y) z),
w as (select y.*, ud.i from y join ud using (uk)),
lm as (select distinct pk, member_id::bigint mid from s where member_id::text ~ '^[0-9]+$'),
le as (select distinct pk, lower(trim(email)) em from s where coalesce(trim(email),'')<>''),
ph as (select distinct pk, right(regexp_replace(coalesce(phone_e164,''),'\\D','','g'),10) p from s where length(regexp_replace(coalesce(phone_e164,''),'\\D','','g'))>=10),
mm as (select ph.pk, ml.lead_id, ml.host_id, ml.source_id, ml.created_at mc, ml.stage_id from ph join momence_leads ml on ml.phone_norm=ph.p union select le.pk, ml.lead_id, ml.host_id, ml.source_id, ml.created_at, ml.stage_id from le join momence_leads ml on ml.email_norm=le.em),
stg as (select distinct on (mm.pk) mm.pk, ls.name sg from mm join x on x.pk=mm.pk left join momence_lead_stages ls on ls.host_id=mm.host_id and ls.stage_id=mm.stage_id order by mm.pk, (mm.source_id in (8082,11615) and abs(extract(epoch from mm.mc-x.created_at))<=172800) desc, mm.mc desc),
mst as (select x.pk, bool_or(mm.source_id in (8082,11615) and abs(extract(epoch from mm.mc-x.created_at))<=172800) wn, bool_or(mm.source_id in (8082,11615) and mm.mc < x.created_at - interval '2 days') wb,
 bool_or(mm.source_id in (8082,11615) and mm.mc > x.created_at + interval '2 days') wa, min(mm.source_id) filter (where mm.source_id not in (8082,11615)) os,
 bool_or(mm.source_id in (8082,11615) and mm.host_id <> case when x.c in ('C','P','H') then 33905 else 13752 end) oh from x left join mm on mm.pk=x.pk group by x.pk),
mx as (select x.pk, max(lm.mid) mid, (select max(q2.member_id) from momence_leads q2 where q2.created_at < x.created_at - interval '1 day') fl from x join lm on lm.pk=x.pk group by x.pk, x.created_at),
mwl as (select lead_id, host_id, created_at, phone_norm, email_norm from momence_leads where ((host_id=13752 and source_id=8082) or (host_id=33905 and source_id=11615)) and created_at >= '2026-09-16T18:30:00Z'),
mwm as (select lead_id, min(xc) xc from (select mwl.lead_id, x.created_at xc from mwl join ph on ph.p=mwl.phone_norm join x on x.pk=ph.pk union all select mwl.lead_id, x.created_at from mwl join le on le.em=mwl.email_norm join x on x.pk=le.pk) z group by lead_id),
bk as (select lm.pk, min(b.starts_at) trial_at from lm join x on x.pk=lm.pk join momence_bookings b on b.member_id=lm.mid and b.checked_in and b.cancelled_at is null and (b.starts_at at time zone 'Asia/Kolkata')::date>=x.d0 group by lm.pk),
sy as (select distinct lm.pk from lm join member_booking_sync ms on ms.member_id=lm.mid and ms.bookings_seen>=0 and ms.last_synced_at>'2026-12-14T07:00:00Z'),
sm as (select lm.pk, t.id from lm join momence_sales t on t.member_id=lm.mid union select lm.pk, t.id from lm join momence_sales t on t.paying_member_id=lm.mid union select le.pk, t.id from le join momence_sales t on t.customer_email=le.em),
cls as (select sm.pk, t.payment_date, t.payment_item it, t.payment_value-t.refunded val,
 case when t.payment_status<>'succeeded' then 'not paid' when t.payment_category='product' then 'retail' when t.membership_type='package-money' or t.payment_item ilike 'money%credit%' then 'money credits'
  when t.payment_value-t.refunded<=0 then 'zero value' when t.payment_item ~* '(2 for 1|intro|complimentary)' then 'intro offer'
  else 'qualifies' end why
 from sm join momence_sales t on t.id=sm.id join x on x.pk=sm.pk left join bk on bk.pk=sm.pk where (t.payment_date at time zone 'Asia/Kolkata')::date>=x.d0),
q as (select pk, count(*) cn, sum(val) rev, min(payment_date) fa, (array_agg(it order by payment_date))[1] fi from cls where why='qualifies' group by pk),
its as (select fi, row_number() over (order by fi)-1 j from (select distinct fi from q) z),
o as (select w.created_at, w.pk, case when bk.trial_at is not null then (bk.trial_at at time zone 'Asia/Kolkata')::date-w.d0 when sy.pk is not null then -1 end td, coalesce(q.cn,0) cn, round(coalesce(q.rev,0)) rev,
 case when q.fa is not null then (q.fa at time zone 'Asia/Kolkata')::date-w.d0 end cd, its.j, exists(select 1 from lm where lm.pk=w.pk) hm,
 case when mst.wn then case when mst.oh then 'h' else 'w' end when mst.wb then 'b' when mst.wa then 'a' when mst.os is not null then 's'||mst.os when mx.mid is not null and mx.fl is not null and mx.mid <= mx.fl then 'x' when mx.mid is not null then 'y' else 'n' end ms, stg.sg
 from w left join bk on bk.pk=w.pk left join sy on sy.pk=w.pk left join q on q.pk=w.pk left join its on its.fi=q.fi left join mst on mst.pk=w.pk left join mx on mx.pk=w.pk left join stg on stg.pk=w.pk)
select json_build_object('at', now(), 'u',(select json_agg(uk order by i) from ud),
'r',(select string_agg(d||c||ch||case when ch='M' and mid ~ '^12025[0-9]{9}0493$' then 'm'||substr(mid,6,9) when ch='G' and gh is not null then 'g'||gh||'~'||i else 'u'||i end||case when n>1 or mem then '.'||n||case when mem then 'm' else '' end else '' end, ' ' order by created_at) from w),
'nm',(select json_agg(json_build_array(coalesce(first_name,'')||' '||left(coalesce(last_name,''),1), coalesce(class_type,'')) order by created_at) from w),
'o',(select json_agg(json_build_array(td, cn, rev, cd, j, hm, ms, sg, created_at > (select max(synced_at) from momence_leads)) order by created_at) from o),
'mw',(select json_agg(json_build_array(to_char(mwl.created_at at time zone 'Asia/Kolkata','MMDD'), case when mwl.host_id=33905 then 'B' else 'M' end, case when mwm.xc is null then null else to_char(mwm.xc at time zone 'Asia/Kolkata','MMDD') end) order by mwl.created_at) from mwl left join mwm on mwm.lead_id=mwl.lead_id),
'ml',(select max(synced_at) from momence_leads),
'it',(select json_agg(fi order by j) from its),
'ex',(select json_object_agg(why, json_build_array(c, v)) from (select why, count(*) c, round(sum(greatest(val,0))) v from cls group by why) e),
'sy',(select count(*) from sy), 'ss',(select max(synced_at) from momence_sales), 'bs',(select max(last_synced_at) from member_booking_sync)) j`;

  // ---------- catalogues ----------
  const mAd = {}, mSet = {}, mCamp = {};
  for (const [id, nm] of Object.entries(M_CAT.c)) mCamp[id] = nm;
  for (const [id, v] of Object.entries(M_CAT.s)) mSet[id] = { name: v[0], camp: v[1] };
  for (const a of M_CAT.a) mAd[a[0]] = { name: a[1], set: a[2], creative: a[3], type: a[4], status: a[5], created: a[6] };
  const gAd = {}, gByUtm = {};
  for (const a of G_ADS) {
    const ag = G_AGS[a[1]], camp = G_CAMPS[ag[1]];
    gAd[a[0]] = { ag: a[1], agName: ag[0], camp: ag[1], label: a[3], cost: a[4], clicks: a[5], impr: a[6], conv: a[7] };
    const k = camp[2] + "|Ad-Group--" + a[2] + "|" + a[3];
    (gByUtm[k] = gByUtm[k] || []).push(a[0]);
  }

  // "Active only": Meta ads whose status is Active in the catalogue, Google ads in a Live campaign
  const isActiveAd = (key) => { if (!key) return false; const id = key.slice(1); if (key[0] === "M") return !!(mAd[id] && mAd[id].status === "A"); if (key[0] === "G") return !!(gAd[id] && G_CAMPS[gAd[id].camp][1] === "Live"); return false; };
  const isLiveGCamp = (cid) => !!(G_CAMPS[cid] && G_CAMPS[cid][1] === "Live");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => (n == null || isNaN(n) ? "–" : Math.round(n).toLocaleString("en-IN"));
  const inr = (n) => (n == null || isNaN(n) ? "–" : "₹" + Math.round(n).toLocaleString("en-IN"));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "–");
  const isTemplate = (s) => /\{\{/.test(s);

  // ---------- parsing & resolution ----------
  // Momence lead stages: one name per stage across both cities, and a broader group for each
  const STG_GROUPS = ["Converted", "Trial completed", "Trial scheduled", "Disqualified", "Unresponsive/unreachable", "Open", "Lost"];
  const STG_CANON = {};
  function stageName(raw, ms) {
    if (!raw) return ms && ms !== "n" && ms !== "y" && ms !== "x" ? "No stage set" : "Not a Momence lead";
    const t = String(raw).replace(/\s+/g, " ").trim(), k = t.toLowerCase();
    return STG_CANON[k] || (STG_CANON[k] = t.replace(/\b(not|for|on|and|to|my|the|or|of)\b/gi, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase()));
  }
  // Order matters: trial stages win over their reason suffix ("Trial completed - Proximity issues" is Trial completed)
  function stageGroup(st) {
    const k = (st || "").toLowerCase();
    if (k.includes("membership sold") || k.includes("converted")) return "Converted";
    if (k.startsWith("trial completed") || k.includes("after trial") || k.includes("post trial") || k.includes("trial feedback") || k.includes("trial participants")) return "Trial completed";
    if (k.startsWith("trial scheduled") || k.startsWith("trial rescheduled")) return "Trial scheduled";
    if (/invalid|wrong (number|contact)|proximity|not interested|language barrier|timings? not suitable|virtual|outside|out of city|other city|disqualif|spam|duplicate/.test(k)) return "Disqualified";
    if (/did not answer|didn't answer|unresponsive|unreachable|not reachable|no response|not responding|not picking|switched off/.test(k)) return "Unresponsive/unreachable";
    if (/dropped|\blost\b/.test(k)) return "Lost";
    return "Open";
  }
  let P_ALL = [], P_REF = new Date(), P_ACTIVE = false;
  function parse(snap) {
    const year = 2026, rows = snap.r ? snap.r.split(" ") : [], out = [];
    rows.forEach((r, i) => {
      const m = r.match(/^(\d\d)(\d\d)([A-Z])([MGO])([mgu])([^.]*)(?:\.(\d+)(m?))?$/);
      if (!m) return;
      const mo = +m[1], dy = +m[2];
      const yr = mo >= 9 && new Date(snap.at || Date.now()).getMonth() + 1 < 9 ? year - 1 : year; // window starts Sep 2026
      const lead = { id: i, mo, dy, date: new Date(Date.UTC(yr, mo - 1, dy)), dk: m[1] + m[2], studio: m[3], ch: m[4], kt: m[5], kv: m[6], n: m[7] ? +m[7] : 1, member: !!m[8] };
      if (snap.nm && snap.nm[i]) { lead.name = snap.nm[i][0]; lead.cls = snap.nm[i][1]; }
      const o = snap.o && snap.o[i];
      if (o) { lead.td = o[0]; lead.trial = o[0] != null && o[0] >= 0; lead.known = o[0] != null; lead.cv = o[1] || 0; lead.conv = lead.cv > 0; lead.rev = o[2] || 0; lead.cd = o[3]; lead.item = o[4] != null && snap.it ? snap.it[o[4]] : ""; lead.hasMember = !!o[5]; lead.ms = o[6] || ""; if (o[8] && lead.ms !== "w" && lead.ms !== "h") lead.ms = "p"; lead.stage = stageName(o[7], lead.ms); }
      else { lead.ms = ""; lead.stage = stageName(null, ""); lead.td = null; lead.trial = false; lead.known = false; lead.cv = 0; lead.conv = false; lead.rev = 0; lead.cd = null; lead.item = ""; lead.hasMember = lead.member; }
      Object.assign(lead, resolve(lead, snap.u || []));
      out.push(lead);
    });
    P_ALL = out; return out;
  }

  function resolve(l, U) {
    if (l.kt === "m") {
      const id = "12025" + l.kv + "0493", ad = mAd[id];
      if (ad) { const set = mSet[ad.set] || {}; return { plat: "Meta", campKey: "M" + set.camp, camp: mCamp[set.camp] || "Unknown campaign", setKey: "M" + ad.set, set: set.name || "Unknown ad set", adKey: "M" + id, ad: ad.name, creative: ad.creative, ctype: CTYPE[ad.type] || "", match: "exact" }; }
      return { plat: "Meta", campKey: "M?", camp: "Ad not in catalogue (new ad)", setKey: "M?", set: "–", adKey: "M" + id, ad: "Ad " + id, match: "id" };
    }
    if (l.kt === "g") {
      const [h, ui] = l.kv.split("~"), adId = G_CLICK[h];
      if (adId && gAd[adId]) return gRes(adId, "exact");
      if (ui != null) return fromUtm(l, U[+ui]);
      return { plat: "Google", campKey: "G?", camp: "Click not found in Google Ads", setKey: "G?", set: "–", adKey: "G?", ad: "–", match: "none" };
    }
    return fromUtm(l, U[+l.kv]);
  }
  function gRes(adId, match) {
    const a = gAd[adId], c = G_CAMPS[a.camp];
    return { plat: "Google", campKey: "G" + a.camp, camp: c[0], setKey: "G" + a.ag, set: a.agName, adKey: "G" + adId, ad: a.label + " · " + adId, match };
  }
  function fromUtm(l, uk) {
    uk = uk || "O:direct";
    const ch = uk[0], body = uk.slice(2);
    if (ch === "O") { const lab = OTHER_LABEL[body] || body; return { plat: "Other", campKey: "O" + lab, camp: lab, setKey: "O" + lab, set: "–", adKey: "O" + lab, ad: "–", match: "none" }; }
    const [c, t, a] = body.split("|");
    if (ch === "G") {
      const cands = gByUtm[body] || [];
      if (cands.length) {
        const iso = l.date.toISOString().slice(0, 10);
        let best = cands[0], bestStart = "";
        for (const id of cands) { const st = G_CAMPS[gAd[id].camp][3]; if (st <= iso && st >= bestStart) { best = id; bestStart = st; } }
        return gRes(best, "utm");
      }
      return { plat: "Google", campKey: "Gu" + c, camp: c || "No campaign tag", setKey: "Gu" + c + t, set: (t || "–").replace("Ad-Group--", ""), adKey: "Gu" + body, ad: a || "–", match: "utm" };
    }
    if (!c && !t && !a) return { plat: "Meta", campKey: "M-", camp: "Meta, no UTM tags", setKey: "M-", set: "–", adKey: "M-", ad: "–", match: "none" };
    if (isTemplate(body)) return { plat: "Meta", campKey: "M{}", camp: "Meta, URL template not filled in", setKey: "M{}", set: "–", adKey: "M{}", ad: "–", match: "none" };
    return { plat: "Meta", campKey: "Mu" + c, camp: c, setKey: "Mu" + c + "|" + t, set: t || "–", adKey: "Mu" + body, ad: a || "–", match: "utm" };
  }

  // ---------- filters ----------
  // f: period ("all" | "7" | "wk" | "30" | "mtd" | "custom"), from/to (YYYY-MM-DD for custom), and lists where empty means "any".
  // What a "lead" is, page-wide: mom = Momence website leads, plat = Meta and Google sign-ups, all = every unique sign-up (backend)
  const BASIS = { mom: ["Momence", "Momence website leads"], plat: ["Platform", "Meta and Google sign-ups"], all: ["Backend", "All unique sign-ups"] };
  let P_BASIS = "mom";
  const EMPTY_F = () => ({ period: "all", from: "", to: "", studios: [], plats: [], cities: [], camps: [], sets: [], formats: [], match: [], outcome: [], items: [], momence: [], stages: [], sgroups: [], base: "mom", member: "all", repeat: "all", cdMax: "", revMin: "", q: "", active: false });
  const OUTCOMES = { trial: "Attended a trial", notrial: "No trial yet", unknown: "Visit data not loaded", conv: "Bought a pack or membership", notconv: "Not converted yet" };
  const MATCHES = { exact: "Exact ad (id or click id)", utm: "UTM names only", none: "No ad match" };
  const formatOf = (l) => l.ctype || (l.plat === "Google" ? "Search ad" : l.plat === "Other" ? "No ad" : "Unknown format");
  const matchOf = (l) => (l.match === "exact" ? "exact" : l.match === "utm" || l.match === "id" ? "utm" : "none");
  const cityOf = (l) => (STUDIOS[l.studio] || ["", ""])[1] || "Unknown";
  const fCount = (f) => ["studios", "plats", "cities", "camps", "sets", "formats", "match", "outcome", "items", "momence", "stages", "sgroups"].reduce((n, k) => n + (f[k].length ? 1 : 0), 0) + (f.base !== "mom") + (f.member !== "all") + (f.repeat !== "all") + (f.cdMax !== "") + (f.revMin !== "") + (f.q ? 1 : 0) + (f.period !== "all") + (f.active ? 1 : 0);
  const leadLevel = (f) => (f.momence && f.momence.length) || (f.stages && f.stages.length) || (f.sgroups && f.sgroups.length) || f.camps.length || f.sets.length || f.formats.length || f.match.length || f.outcome.length || f.items.length || f.member !== "all" || f.repeat !== "all" || f.cdMax !== "" || f.revMin !== "" || f.q;

  function periodRange(period, ref, f) {
    const end = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate()));
    if (period === "custom" && f) {
      const a = f.from ? new Date(f.from + "T00:00:00Z") : new Date(Date.UTC(2026, 8, 17)), b = f.to ? new Date(f.to + "T00:00:00Z") : end;
      return a <= b ? [a, b] : [b, a];
    }
    if (period === "7") return [new Date(end - 6 * 864e5), end];
    if (period === "30") return [new Date(end - 29 * 864e5), end];
    if (period === "mtd") return [new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1)), end];
    if (period === "wk") { const dow = (end.getUTCDay() + 4) % 7; return [new Date(end - dow * 864e5), end]; } // Wed→Tue reporting week
    if (period === "lw") { const dow = (end.getUTCDay() + 4) % 7, st = new Date(end - dow * 864e5); return [new Date(st - 7 * 864e5), new Date(st - 864e5)]; }
    if (period === "lm") return [new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, 1)), new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0))];
    return [new Date(Date.UTC(2026, 8, 17)), end];
  }
  function outcomeOk(l, list) {
    if (!list.length) return true;
    return list.some((o) => (o === "trial" && l.trial) || (o === "notrial" && l.known && !l.trial) || (o === "unknown" && !l.known) || (o === "conv" && l.conv) || (o === "notconv" && !l.conv));
  }
  // Everything except the date window, so the previous-period comparison uses the same filters
  function matchNonDate(l, f) {
    if (f.active && !isActiveAd(l.adKey)) return false;
    if (f.studios.length && !f.studios.includes(l.studio)) return false;
    if (f.plats.length && !f.plats.includes(l.ch)) return false;
    if (f.cities.length && !f.cities.includes(cityOf(l))) return false;
    if (f.camps.length && !f.camps.includes(l.campKey)) return false;
    if (f.sets.length && !f.sets.includes(l.setKey)) return false;
    if (f.formats.length && !f.formats.includes(formatOf(l))) return false;
    if (f.match.length && !f.match.includes(matchOf(l))) return false;
    if (!outcomeOk(l, f.outcome)) return false;
    if (f.items.length && !f.items.includes(l.item)) return false;
    if (f.stages && f.stages.length && !f.stages.includes(l.stage)) return false;
    if (f.sgroups && f.sgroups.length && !f.sgroups.includes(stageGroup(l.stage))) return false;
    if (f.momence && f.momence.length) { if (!f.momence.includes(msKind(l))) return false; }
    else if (f.base === "mom" && msKind(l) !== "w" && msKind(l) !== "p") return false; // default: count only leads matched as Momence website leads
    if (f.base === "plat" && l.ch !== "M" && l.ch !== "G") return false;
    if (f.member === "yes" && !l.hasMember) return false;
    if (f.member === "no" && l.hasMember) return false;
    if (f.repeat === "yes" && l.n < 2) return false;
    if (f.repeat === "no" && l.n > 1) return false;
    if (f.cdMax !== "" && !(l.conv && l.cd != null && l.cd <= +f.cdMax)) return false;
    if (f.revMin !== "" && !(l.rev >= +f.revMin)) return false;
    if (f.q) { const t = f.q.toLowerCase(); if (!((l.camp || "") + " " + (l.set || "") + " " + (l.ad || "") + " " + (l.name || "") + " " + (l.cls || "") + " " + (l.item || "")).toLowerCase().includes(t)) return false; }
    return true;
  }
  // A lead counts as converted in a window only if its first qualified purchase came by the window's last day.
  function cutoff(l, b) { if (!l.conv || l.cd == null || +l.date + l.cd * 864e5 <= +b) return l; return Object.assign({}, l, { conv: false, cv: 0, rev: 0, cd: null, item: "", laterConv: true }); }
  function filterLeads(leads, f, ref) {
    P_REF = ref; P_ACTIVE = !!f.active;
    const [a, b] = periodRange(f.period, ref, f), today = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate()), cut = +b < today;
    const out = []; for (const l0 of leads) { if (l0.date < a || l0.date > b) continue; const l = cut ? cutoff(l0, b) : l0; if (matchNonDate(l, f)) out.push(l); }
    return out;
  }
  function googleSpend(f, ref) {
    const [a, b] = periodRange(f.period, ref, f); let s = 0;
    for (const [cid, days] of Object.entries(G_DAILY)) {
      if (f.active && !isLiveGCamp(cid)) continue;
      if (f.camps.length && !f.camps.includes("G" + cid)) continue;
      for (const [dk, v] of Object.entries(days)) { const d = new Date(Date.UTC(2026, +dk.slice(0, 2) - 1, +dk.slice(2))); if (d >= a && d <= b) s += v; }
    }
    return s;
  }
  function campSpend(cid, f, ref) {
    const [a, b] = periodRange(f.period, ref, f); let s = 0;
    for (const [dk, v] of Object.entries(G_DAILY[cid] || {})) { const d = new Date(Date.UTC(2026, +dk.slice(0, 2) - 1, +dk.slice(2))); if (d >= a && d <= b) s += v; }
    return s;
  }
  function group(leads, key) { const m = new Map(); for (const l of leads) { const k = l[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(l); } return m; }

  // The filter panel. Options are built from the leads the other filters leave, so lists stay relevant.
  const PERIODS = { all: "Since 17 Sep", wk: "This week (Wed–Tue)", lw: "Last week (Wed–Tue)", 7: "Last 7 days", 30: "Last 30 days", mtd: "This month", lm: "Last month", custom: "Custom dates" };
  function filterPanel(all, f, ref, open, shown, fopen) {
    const chip = (key, v, label, extra = "") => `<button class="chip" data-multi="${key}" data-v="${esc(v)}" aria-pressed="${f[key].includes(v)}"${extra}>${label}</button>`;
    const one = (key, v, label) => `<button class="chip" data-one="${key}" data-v="${v}" aria-pressed="${f[key] === v}">${label}</button>`;
    const counts = (key, fn) => { const m = new Map(); for (const l of all) { const k = fn(l); if (k == null || k === "") continue; if (!m.has(k)) m.set(k, { n: 0, label: null, l }); m.get(k).n++; } return m; };
    const [a, b] = periodRange(f.period, ref, f), iso = (d) => d.toISOString().slice(0, 10);
    const inWin = all.filter((l) => l.date >= a && l.date <= b);
    const scoped = (except) => inWin.filter((l) => matchNonDate(l, Object.assign({}, f, { [except]: [] })));
    const list = (key, title, fnKey, fnLabel, searchable) => {
      const m = new Map(); for (const l of scoped(key)) { const k = fnKey(l); if (k == null || k === "") continue; if (!m.has(k)) m.set(k, { n: 0, label: fnLabel(l), plat: l.plat }); m.get(k).n++; }
      for (const k of f[key]) if (!m.has(k)) m.set(k, { n: 0, label: k, plat: "" });
      const rows = [...m.entries()].sort((x, y) => y[1].n - x[1].n).map(([k, v]) => `<label class="ck" data-txt="${esc(String(v.label).toLowerCase())}"><input type="checkbox" data-list="${key}" value="${esc(k)}"${f[key].includes(k) ? " checked" : ""}>${v.plat ? `<span class="dot d${v.plat[0]}"></span>` : ""}<span class="ck-l">${esc(v.label)}</span><span class="ck-n">${v.n}</span></label>`).join("");
      return `<div class="fbox"><div class="fbox-h"><b>${title}</b>${f[key].length ? `<button class="lnk" data-clear="${key}">Clear ${f[key].length}</button>` : ""}</div>${searchable ? `<input class="fsearch" type="search" data-search="${key}" placeholder="Find ${title.toLowerCase()}" aria-label="Find ${title.toLowerCase()}">` : ""}<div class="cklist" id="ck-${key}">${rows || '<p class="muted sm">Nothing in this view</p>'}</div></div>`;
    };
    const active = [];
    const add = (key, v, label) => active.push(`<button class="achip" data-unset="${key}" data-v="${esc(v)}" title="Remove this filter">${esc(label)} <span aria-hidden="true">×</span></button>`);
    if (f.period !== "all") add("period", "", f.period === "custom" ? `${f.from || "17 Sep"} to ${f.to || "today"}` : PERIODS[f.period]);
    f.studios.forEach((s) => add("studios", s, STUDIOS[s][0])); f.plats.forEach((p) => add("plats", p, PLAT[p])); f.cities.forEach((c) => add("cities", c, c));
    const campName = {}, setName = {}; for (const l of all) { campName[l.campKey] = l.camp; setName[l.setKey] = l.set; }
    f.camps.forEach((c) => add("camps", c, "Campaign: " + (campName[c] || c))); f.sets.forEach((c) => add("sets", c, "Ad set: " + (setName[c] || c)));
    f.formats.forEach((c) => add("formats", c, c)); f.match.forEach((c) => add("match", c, MATCHES[c])); f.outcome.forEach((c) => add("outcome", c, OUTCOMES[c])); f.items.forEach((c) => add("items", c, "Bought: " + c)); (f.momence || []).forEach((c) => add("momence", c, "Momence: " + MSK[c])); (f.sgroups || []).forEach((c) => add("sgroups", c, "Stage group: " + c)); (f.stages || []).forEach((c) => add("stages", c, "Stage: " + c));
    if (f.base !== "mom") add("base", "", "Counting: " + (BASIS[f.base] || BASIS.all)[1]);
    if (f.member !== "all") add("member", "", f.member === "yes" ? "Has a Momence profile" : "No Momence profile");
    if (f.repeat !== "all") add("repeat", "", f.repeat === "yes" ? "Submitted more than once" : "Submitted once");
    if (f.cdMax !== "") add("cdMax", "", `Converted within ${f.cdMax} days`); if (f.revMin !== "") add("revMin", "", `Revenue ≥ ₹${(+f.revMin).toLocaleString("en-IN")}`); if (f.q) add("q", "", `“${f.q}”`);
    const n = fCount(f), [pa0, pb0] = [a, b], dstr = (d) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
    if (!fopen) return `<div class="fhead"><button id="ftoggle" class="more" aria-expanded="false">Filters ▸${n ? ` <b>${n}</b>` : ""}</button><span class="fper">${esc(PERIODS[f.period] || "")} · ${dstr(pa0)} to ${dstr(pb0)}</span>${active.length ? `<div class="achips inline">${active.join("")}</div>` : ""}${n ? '<button id="freset" class="lnk">Reset all</button>' : ""}<span class="fcount"><b>${fmt(shown)}</b> of ${fmt(all.length)} leads</span></div>`;
    return `<div class="fhead"><button id="ftoggle" class="more" aria-expanded="true">Filters ▾${n ? ` <b>${n}</b>` : ""}</button><span class="fper">${esc(PERIODS[f.period] || "")} · ${dstr(pa0)} to ${dstr(pb0)}</span></div><div class="fbar">
      <div class="fg"><span>Period</span>${["all", "wk", "lw", "7", "30", "mtd", "lm"].map((p) => `<button data-f="period" data-v="${p}" aria-pressed="${f.period === p}">${PERIODS[p]}</button>`).join("")}
        <label class="dt">From <input type="date" id="ffrom" min="2026-09-17" value="${f.period === "custom" ? f.from : iso(a)}"></label><label class="dt">To <input type="date" id="fto" min="2026-09-17" value="${f.period === "custom" ? f.to : iso(b)}"></label></div>
      <div class="fg"><span>Studio</span>${Object.keys(STUDIOS).filter((s) => s !== "X").map((s) => chip("studios", s, STUDIOS[s][0])).join("")}</div>
      <div class="fg"><span>Platform</span>${["M", "G", "O"].map((p) => chip("plats", p, `<span class="dot d${p}"></span>${PLAT[p]}`)).join("")}</div>
      <div class="fg fg-end"><button id="fmore" class="more" aria-expanded="${open}">${open ? "Hide filters" : "More filters"}${n ? ` <b>${n}</b>` : ""}</button>${n ? '<button id="freset" class="lnk">Reset all</button>' : ""}<span class="fcount"><b>${fmt(shown)}</b> of ${fmt(all.length)} leads</span></div>
    </div>
    ${active.length ? `<div class="achips">${active.join("")}</div>` : ""}
    <div class="fpanel" ${open ? "" : "hidden"}>
      ${list("camps", "Campaigns", (l) => l.campKey, (l) => l.camp, true)}
      ${list("sets", "Ad sets and ad groups", (l) => l.setKey, (l) => l.set + "  ·  " + l.camp, true)}
      ${list("items", "First purchase", (l) => (l.conv ? l.item : ""), (l) => l.item, false)}
      ${list("stages", "Momence stage", (l) => l.stage, (l) => l.stage, true)}
      <div class="fbox"><div class="fbox-h"><b>Momence stage group</b>${f.sgroups.length ? '<button class="lnk" data-clear="sgroups">Clear</button>' : ""}</div><div class="chips">${STG_GROUPS.map((g) => chip("sgroups", g, esc(g))).join("")}</div></div>
      <div class="fbox"><div class="fbox-h"><b>Lead outcome</b>${f.outcome.length ? '<button class="lnk" data-clear="outcome">Clear</button>' : ""}</div><div class="chips">${Object.entries(OUTCOMES).map(([k, v]) => chip("outcome", k, v)).join("")}</div>
        <div class="fbox-h mt"><b>Converted within</b></div><div class="row"><input type="number" min="0" step="1" data-num="cdMax" value="${esc(f.cdMax)}" placeholder="any"> <span class="muted sm">days of signing up</span></div>
        <div class="fbox-h mt"><b>Revenue per lead at least</b></div><div class="row"><span class="muted">₹</span><input type="number" min="0" step="500" data-num="revMin" value="${esc(f.revMin)}" placeholder="any"></div></div>
      <div class="fbox"><div class="fbox-h"><b>Ad format</b></div><div class="chips">${[...counts("formats", formatOf).keys()].sort().map((k) => chip("formats", k, esc(k))).join("")}</div>
        <div class="fbox-h mt"><b>How the ad was matched</b></div><div class="chips">${Object.entries(MATCHES).map(([k, v]) => chip("match", k, v)).join("")}</div>
        <div class="fbox-h mt"><b>City</b></div><div class="chips">${["Mumbai", "Bengaluru"].map((c) => chip("cities", c, c)).join("")}</div></div>
      <div class="fbox"><div class="fbox-h"><b>Count leads</b></div><div class="chips">${one("base", "mom", "Momence website leads")}${one("base", "plat", "Platform (Meta + Google sign-ups)")}${one("base", "all", "Backend (all unique sign-ups)")}</div>
        <div class="fbox-h mt"><b>Momence lead status</b>${f.momence.length ? '<button class="lnk" data-clear="momence">Clear</button>' : ""}</div><div class="chips">${["w", "p", "x", "o", "b", "a", "y", "n"].map((k) => chip("momence", k, MSK[k])).join("")}</div></div>
      <div class="fbox"><div class="fbox-h"><b>Momence profile</b></div><div class="chips">${one("member", "all", "Any")}${one("member", "yes", "Has one")}${one("member", "no", "None")}</div>
        <div class="fbox-h mt"><b>Form submissions</b></div><div class="chips">${one("repeat", "all", "Any")}${one("repeat", "no", "Once")}${one("repeat", "yes", "More than once")}</div>
        <div class="fbox-h mt"><b>Search leads and ads</b></div><input type="search" id="fq" value="${esc(f.q)}" placeholder="Name, class, campaign, ad set, ad" aria-label="Search leads and ads"><p class="muted sm">Press Enter to apply. Names are searchable when the page reads Supabase live.</p></div>
    </div>`;
  }


  // ---------- creative previews ----------
  const VIEW = new Map(); // adKey or creative key -> row shown in a table, for the viewer
  function mediaOf(key) {
    if (!key) return null;
    if (key[0] === "M" && /^M\d+$/.test(key)) { const c = CRE[key.slice(1)]; return c ? { kind: c.t === "v" ? "video" : "image", src: "thumbs/" + c.m + ".jpg", link: c.p, head: c.h, body: c.b } : null; }
    if (key[0] === "G" && G_TEXT[key.slice(1)]) { const t = G_TEXT[key.slice(1)]; return { kind: "text", lines: t.slice(0, 3), body: t[3] }; }
    return null;
  }
  const GLOGO = '<svg viewBox="0 0 48 48" aria-hidden="true" class="glogo"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.5 5.8c4.4-4 6.8-10 6.8-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
  // Hover preview: a larger image, a moving strip of frames for videos, or the search ad as it shows on Google
  function hoverHTML(key) {
    const m = mediaOf(key), r = VIEW.get(key); if (!m) return "";
    const name = r ? esc(r.name) : "";
    if (m.kind === "text") return `<div class="hv-g"><div class="hv-gtop">${GLOGO}<span>Sponsored · physique57india.com</span></div><div class="hv-gh">${m.lines.map(esc).join(" | ")}</div><p>${esc(m.body || "")}</p>${name ? `<div class="hv-n">${name}</div>` : ""}</div>`;
    const fr = m.kind === "video" && typeof FRAMES !== "undefined" && FRAMES[key.slice(1)];
    const media = fr ? `<div class="hv-v"><span class="hv-strip" style="background-image:url('frames/${fr.v}.jpg');background-size:${fr.n * 100}% 100%;aspect-ratio:${fr.w}/${fr.h};animation-timing-function:steps(${fr.n}, jump-none)"></span><i class="hv-live">Preview</i></div>` : `<img src="${m.src}" alt="">`;
    return `<div class="hv-m${m.kind === "video" ? " vid" : ""}">${media}</div>${m.head || name ? `<div class="hv-cap">${m.head ? `<b>${esc(m.head)}</b>` : ""}${name ? `<span>${name}</span>` : ""}</div>` : ""}${m.kind === "video" ? `<div class="hv-hint">${fr ? "Moving preview from the video's frames. Click to play it." : "Click to play the video."}</div>` : ""}`;
  }
  function thumb(key, small) {
    const m = mediaOf(key), cls = "thumb" + (small ? " sm" : "");
    if (!m) return `<span class="${cls} none" aria-hidden="true"></span>`;
    if (m.kind === "text") return `<button class="${cls} gads" data-view="${esc(key)}" aria-label="Show the search ad">${GLOGO}${small ? "" : "<span>Search ad</span>"}</button>`;
    return `<button class="${cls}" data-view="${esc(key)}" aria-label="${m.kind === "video" ? "Play" : "Enlarge"} the creative"><img src="${m.src}" alt="" loading="lazy" decoding="async">${m.kind === "video" ? '<i class="play" aria-hidden="true"></i>' : ""}</button>`;
  }
  function viewerHTML(key, pos, total) {
    const m = mediaOf(key), r = VIEW.get(key);
    if (!m) return "";
    const s = r && r.s, all = r && r.allTime;
    const stat = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`;
    const media = m.kind === "text"
      ? `<div class="lb-g"><div class="lb-gurl">Sponsored · physique57india.com</div><div class="lb-gh">${m.lines.map(esc).join(" | ")}</div><p>${esc(m.body || "")}</p></div>`
      : `<div class="lb-m">${m.kind === "video" && typeof FRAMES !== "undefined" && FRAMES[key.slice(1)] ? (() => { const fr = FRAMES[key.slice(1)]; return `<span class="hv-strip lbstrip" style="background-image:url('frames/${fr.v}.jpg');background-size:${fr.n * 100}% 100%;aspect-ratio:${fr.w}/${fr.h};animation-timing-function:steps(${fr.n}, jump-none)"></span>`; })() : `<img src="${m.src}" alt="${esc(r ? r.name : "Creative")}">`}${m.kind === "video" ? `<video class="lb-vid" src="/api/video/${esc(key.slice(1))}" poster="${esc(m.src)}" controls autoplay playsinline preload="auto" data-fb="${esc(m.link || "")}"></video><div class="lb-vmsg" hidden>Couldn't play the video here.${m.link ? ` <a href="${esc(m.link)}" target="_blank" rel="noopener noreferrer">Open it on Facebook</a>` : ""}</div>` : ""}</div>`;
    return `<div class="lb-card" role="dialog" aria-modal="true" aria-label="Creative preview">
      <button class="lb-x" data-lb="close" aria-label="Close">×</button>
      ${media}
      <div class="lb-info">
        <div class="lb-t">${r ? `<span class="dot d${r.plat[0]}"></span>${esc(r.name)}` : ""}</div>
        ${r && r.camp ? `<div class="muted sm">${esc(r.camp)}${r.set ? " › " + esc(r.set) : ""}</div>` : ""}
        ${m.head ? `<p class="lb-h">${esc(m.head)}</p>` : ""}${m.kind !== "text" && m.body ? `<p class="lb-b">${esc(m.body)}</p>` : ""}
        ${s ? `<div class="lb-s">${stat("Leads", fmt(s.leads))}${stat("Trials", fmt(s.trials))}${stat("Converted", fmt(s.conv))}${stat("Revenue", s.rev ? inr(s.rev) : "–")}${stat("Spend", all && r.spend != null ? inr(r.spend) : "–")}${stat("CAC", r.cac != null ? inr(r.cac) : "–")}</div>` : ""}
        <div class="lb-nav">${m.link ? `<a href="${esc(m.link)}" target="_blank" rel="noopener noreferrer">${m.kind === "video" ? "Open on Facebook" : "Open the ad on Facebook"}</a>` : "<span></span>"}<span class="muted sm">${total > 1 ? `${pos + 1} of ${total}` : ""}</span><span><button data-lb="prev" aria-label="Previous creative">‹</button><button data-lb="next" aria-label="Next creative">›</button></span></div>
      </div></div>`;
  }

  // ---------- rendering ----------
  // Spend sources: Meta per-ad lifetime spend from the Creative Performance v2 sheet (through M_SPEND_THROUGH),
  // Google per-ad lifetime cost and per-campaign daily cost from the Google Ads account.
  function adSpend(adKey) {
    if (!adKey) return null;
    if (adKey[0] === "M" && /^M\d{18}$/.test(adKey)) { const s = M_SPEND[adKey.slice(1)]; return s ? s[0] : null; }
    if (adKey[0] === "G" && gAd[adKey.slice(1)]) return gAd[adKey.slice(1)].cost;
    return null;
  }
  const ALL_TIME = (f) => f.period === "all";

  function stats(ls) {
    const s = { leads: ls.length, known: 0, trials: 0, conv: 0, rev: 0, cd: [] };
    for (const l of ls) { if (l.known) s.known++; if (l.trial) s.trials++; if (l.conv) { s.conv++; s.rev += l.rev; if (l.cd != null) s.cd.push(l.cd); } }
    return s;
  }
  const median = (a) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

  // One spend figure for every place: the ads in view (or every ad that spent, when no lead-level filter is on)
  function periodSpend(leads, f, ref) {
    const [a, b] = periodRange(f.period, ref, f);
    return adRows(leads, f).reduce((t, r) => t + ((ALL_TIME(f) ? adSpend(r.key) : (spendIn(r.key, a, b) || {}).spend) || 0), 0);
  }
  function kpis(all, leads, f, ref, snap) {
    const subs = leads.reduce((s, l) => s + l.n, 0), st = stats(leads);
    const paid = leads.filter((l) => l.ch !== "O"), exact = paid.filter((l) => l.match === "exact").length;
    const spend = periodSpend(leads, f, ref), spendNote = ALL_TIME(f) ? (leadLevel(f) ? "lifetime spend on the ads in view" : "lifetime spend on every ad") : (leadLevel(f) ? "estimated spend in this period on the ads in view" : "estimated spend in this period on every ad that ran");
    let prev = "";
    if (f.period === "7" || f.period === "30") {
      const days = +f.period, [a] = periodRange(f.period, ref, f), pa = new Date(a - days * 864e5), pb = new Date(a - 864e5);
      const pc = all.filter((l) => l.date >= pa && l.date <= pb && matchNonDate(l, f)).length;
      if (pc) { const d = Math.round(((leads.length - pc) / pc) * 100); prev = `<span class="delta ${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : ""}${d}% vs previous ${days} days</span>`; }
    }
    const md = median(st.cd);
    const tile = (label, value, sub, cls = "", m = "leads") => `<div class="kpi ${cls} ddk" tabindex="0" role="button"${DD("all", "", m)}><div class="kpi-l">${label}</div><div class="kpi-v">${value}</div><div class="kpi-s">${sub}</div></div>`;
    const cac = st.conv && spend ? inr(spend / st.conv) : "–";
    return `<div class="kpis">
      ${tile(f.momence && f.momence.length ? "Leads" : f.base === "mom" ? "Leads in Momence" : f.base === "plat" ? "Platform leads" : "Unique sign-ups", fmt(leads.length), (prev ? prev + " · " : "") + (snap && snap.mw && f.base === "mom" ? (() => { const rc = recon(all, f, ref, snap); return `of ${fmt(rc.leads)} unique sign-ups · Momence website leads ${fmt(rc.mom)}`; })() : `${fmt(subs - leads.length)} repeat submissions removed` + (snap && snap.mw && !(f.momence && f.momence.length) ? (() => { const rc = recon(all, f, ref, snap); return ` · ${fmt(rc.by.w || 0)} matched as Momence website leads`; })() : "")))}
      ${tile("Trials attended", fmt(st.trials), st.known ? `${pct(st.trials, st.known)} of ${fmt(st.known)} leads with visit data` : "Visit data still loading", "", "trials")}
      ${tile("Converted", fmt(st.conv), `${pct(st.conv, leads.length)} of leads made a qualified purchase`, "good", "conv")}
      ${tile("Revenue from converts", inr(st.rev), md != null ? (md < 1 ? "half bought on the day they signed up" : `median ${Math.round(md)} days from sign-up to purchase`) : "Qualifying sales only", "", "rev")}
      ${tile("Cost per conversion", cac, spend ? `${inr(spend)} ${spendNote}` : "No spend matched", "", "cac")}
      ${tile("Matched to the exact ad", pct(exact, paid.length), `${fmt(exact)} of ${fmt(paid.length)} ad leads, by ad id or click id`, "", "match")}
    </div>`;
  }
  function inRange(l, f, ref) { const [a, b] = periodRange(f.period, ref, f); return l.date >= a && l.date <= b && matchNonDate(l, f); }

  function funnel(leads) {
    const rows = ["M", "G", "O"].map((k) => { const ls = leads.filter((l) => l.ch === k); return [k, stats(ls)]; }).filter(([, s]) => s.leads);
    const max = Math.max(1, ...rows.map(([, s]) => s.leads));
    return rows.map(([k, s]) => `<div class="fn">
      <div class="fn-h"${DD("plat", k, "leads")}><span class="dot d${k}"></span><b>${PLAT[k]}</b><span class="muted sm">${inr(s.rev)} revenue</span></div>
      <div class="fn-r"${DD("plat", k, "leads")}><span>Leads</span><span class="fn-b"><i class="s${k}" style="width:${(s.leads / max) * 100}%"></i></span><b>${fmt(s.leads)}</b></div>
      <div class="fn-r"${DD("plat", k, "trials")}><span>Trials</span><span class="fn-b"><i class="s${k}" style="opacity:.7;width:${(s.trials / max) * 100}%"></i></span><b>${fmt(s.trials)}</b><span class="muted sm">${pct(s.trials, s.known)}</span></div>
      <div class="fn-r"${DD("plat", k, "conv")}><span>Converted</span><span class="fn-b"><i class="s${k}" style="opacity:.45;width:${(s.conv / max) * 100}%"></i></span><b>${fmt(s.conv)}</b><span class="muted sm">${pct(s.conv, s.leads)}</span></div>
    </div>`).join("") || '<p class="muted">No leads in this view.</p>';
  }

  function trend(leads, f, ref) {
    const [a, b] = periodRange(f.period, ref, f), days = Math.round((b - a) / 864e5) + 1, buckets = [];
    for (let i = 0; i < days; i++) buckets.push({ d: new Date(+a + i * 864e5), M: 0, G: 0, O: 0, cv: 0 });
    for (const l of leads) { const i = Math.round((l.date - a) / 864e5); if (buckets[i]) { buckets[i][l.ch]++; if (l.conv) buckets[i].cv++; } }
    const max = Math.max(1, ...buckets.map((x) => x.M + x.G + x.O)), W = 900, H = 200, pad = 28, bw = (W - pad) / days;
    const nice = Math.ceil(max / 5) * 5;
    let bars = "", dots = "";
    buckets.forEach((x, i) => {
      let y = H - 18; const xx = pad + i * bw + bw * 0.12, w = Math.max(1, bw * 0.76);
      for (const k of ["M", "G", "O"]) { if (!x[k]) continue; const h = (x[k] / nice) * (H - 30); y -= h; bars += `<rect class="b${k}"${DD("day", isoDay(x.d), "leads", k)} x="${xx.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5"><title>${x.d.getUTCDate()} ${x.d.toLocaleString("en", { month: "short", timeZone: "UTC" })}: ${x[k]} ${PLAT[k]}</title></rect>`; }
      if (x.cv) dots += `<circle class="cvdot"${DD("day", isoDay(x.d), "conv")} cx="${(xx + w / 2).toFixed(1)}" cy="${(y - 6).toFixed(1)}" r="${Math.min(5, 2.5 + x.cv)}"><title>${x.cv} of these leads later converted</title></circle>`;
    });
    let grid = "";
    for (let g = 0; g <= 4; g++) { const v = (nice / 4) * g, y = H - 18 - (v / nice) * (H - 30); grid += `<line x1="${pad}" x2="${W}" y1="${y}" y2="${y}" class="grid"/><text x="${pad - 6}" y="${y + 4}" class="ax" text-anchor="end">${Math.round(v)}</text>`; }
    let labels = "", step = Math.ceil(days / 10);
    buckets.forEach((x, i) => { if (i % step === 0) labels += `<text x="${(pad + i * bw + bw / 2).toFixed(1)}" y="${H - 2}" class="ax" text-anchor="middle">${x.d.getUTCDate()} ${x.d.toLocaleString("en", { month: "short", timeZone: "UTC" })}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Unique leads per day by platform, with leads that later converted marked">${grid}${bars}${dots}${labels}</svg>`;
  }

  function studioBars(leads) {
    const g = group(leads, "studio"), max = Math.max(1, ...[...g.values()].map((v) => v.length));
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length).map(([s, ls]) => {
      const c = { M: 0, G: 0, O: 0 }; ls.forEach((l) => c[l.ch]++); const st = stats(ls);
      const seg = (k) => (c[k] ? `<span class="seg s${k}" style="width:${(c[k] / max) * 100}%" title="${c[k]} ${PLAT[k]}"></span>` : "");
      return `<div class="sb"${DD("studio", s, "leads")}><div class="sb-l">${esc(STUDIOS[s][0])}<small>${esc(STUDIOS[s][1])} · ${st.trials} trials · ${st.conv} conv.</small></div><div class="sb-bar">${seg("M")}${seg("G")}${seg("O")}</div><div class="sb-n">${ls.length}</div></div>`;
    }).join("");
  }

  // Cost cells shared by the campaign tree and the ad and creative tables
  function costCells(s, spend, f) {
    const all = ALL_TIME(f), sp = all ? spend : null;
    return `<td class="num" data-m="spend">${sp != null ? inr(sp) : "–"}</td><td class="num" data-m="cpl">${sp && s.leads ? inr(sp / s.leads) : "–"}</td><td class="num" data-m="cpt">${sp && s.trials ? inr(sp / s.trials) : "–"}</td><td class="num" data-m="cac">${sp && s.conv ? `<b>${inr(sp / s.conv)}</b>` : sp ? '<span class="muted">no conv.</span>' : "–"}</td><td class="num" data-m="roas">${sp && s.rev ? (s.rev / sp).toFixed(2) + "×" : "–"}</td>`;
  }
  const outCells = (s) => `<td class="num" data-m="leads">${fmt(s.leads)}</td><td class="num" data-m="trials">${fmt(s.trials)}<span class="muted sm">${pct(s.trials, s.known)}</span></td><td class="num" data-m="conv">${s.conv ? `<b>${fmt(s.conv)}</b>` : "0"}<span class="muted sm">${pct(s.conv, s.leads)}</span></td><td class="num" data-m="rev">${s.rev ? inr(s.rev) : "–"}</td>`;
  const HEAD_OUT = `<th class="num">Leads</th><th class="num">Trials</th><th class="num">Conv.</th><th class="num">Revenue</th>`;
  const HEAD_COST = `<th class="num">Spend</th><th class="num">CPL</th><th class="num">Cost / trial</th><th class="num">CAC</th><th class="num">ROAS</th>`;

  function campaignTable(leads, f, ref) {
    const camps = group(leads, "campKey");
    const sumSpend = (ls) => { const keys = new Set(ls.map((l) => l.adKey)); let t = 0, any = false; for (const k of keys) { const v = adSpend(k); if (v != null) { t += v; any = true; } } return any ? t : null; };
    const rows = [...camps.entries()].sort((a, b) => b[1].length - a[1].length).map(([ck, ls]) => {
      const first = ls[0], cid = ck.slice(1), isG = ck[0] === "G" && G_CAMPS[cid];
      const sets = [...group(ls, "setKey").entries()].sort((a, b) => b[1].length - a[1].length).map(([sk, sl]) => {
        const ads = [...group(sl, "adKey").entries()].sort((a, b) => b[1].length - a[1].length).map(([ak, al]) => {
          const a0 = al[0];
          return `<tr class="ad"${DD("ad", ak, "leads")}><td><span class="tinline">${thumb(ak, true)}</span><span class="lvl">Ad</span>${esc(a0.ad)} ${badge(a0.match)}${a0.ctype ? ` <span class="muted sm">${esc(a0.ctype)}</span>` : ""}</td>${outCells(stats(al))}${costCells(stats(al), adSpend(ak), f)}</tr>`;
        }).join("");
        return `<tr class="set"${DD("set", sk, "leads")}><td><span class="lvl">${first.plat === "Google" ? "Ad group" : "Ad set"}</span>${esc(sl[0].set)}</td>${outCells(stats(sl))}${costCells(stats(sl), sumSpend(sl), f)}</tr>${ads}`;
      }).join("");
      const status = isG ? `<span class="pill ${G_CAMPS[cid][1] === "Live" ? "live" : ""}">${G_CAMPS[cid][1]}</span>` : "";
      return `<tbody class="camp" data-open="0"><tr class="c" tabindex="0"${DD("camp", ck, "leads")}><td><span class="chev">▸</span><span class="dot d${first.plat[0]}"></span>${esc(first.camp)} ${status}</td>${outCells(stats(ls))}${costCells(stats(ls), sumSpend(ls), f)}</tr>${sets}</tbody>`;
    }).join("");
    return `<table class="tree"><thead><tr><th>Campaign › ad set › ad</th>${HEAD_OUT}${HEAD_COST}</tr></thead>${rows}</table>`;
  }
  const badge = (m) => m === "exact" ? `<span class="tag ok" title="Matched by ad id or Google click id">exact</span>` : m === "utm" ? `<span class="tag mid" title="Matched by UTM names only">UTM</span>` : m === "id" ? `<span class="tag mid">id only</span>` : `<span class="tag no">unmatched</span>`;

  // One row per ad (every platform), including ads that spent money but brought no lead in the view
  function adRows(leads, f) {
    const m = new Map();
    for (const l of leads) {
      const noAd = l.plat === "Other" || l.adKey === "M-" || l.adKey === "M{}";
      if (!m.has(l.adKey)) m.set(l.adKey, noAd ? { key: l.adKey, plat: l.plat, name: l.plat === "Other" ? "No ad: " + (l.ad && l.ad !== "-" ? l.ad : (l.camp && l.camp !== "-" ? l.camp : "direct visit")) : "Meta ad, " + (l.adKey === "M-" ? "no tracking tags" : "tags not filled in"), camp: l.plat === "Other" ? "Not from an ad" : (l.camp || "Meta, ad unknown"), set: l.plat === "Other" ? "Not from an ad" : (l.set || "Ad set unknown"), ctype: "", match: "none", noAd: true, ls: [] } : { key: l.adKey, plat: l.plat, name: l.ad, camp: l.camp, set: l.set, ctype: l.ctype || (l.plat === "Google" ? "Search ad" : ""), match: l.match, ls: [] });
      m.get(l.adKey).ls.push(l);
    }
    // Ads whose sign-ups in view weren't matched in Momence still spent money: keep them as rows with no leads
    if (f.base === "mom" && !(f.momence && f.momence.length)) for (const l of filterLeads(P_ALL, Object.assign({}, f, { base: "all" }), P_REF)) {
      if (m.has(l.adKey) || l.plat === "Other" || l.adKey === "M-" || l.adKey === "M{}") continue;
      m.set(l.adKey, { key: l.adKey, plat: l.plat, name: l.ad, camp: l.camp, set: l.set, ctype: l.ctype || (l.plat === "Google" ? "Search ad" : ""), match: l.match, ls: [] });
    }
    if (!leadLevel(f)) {
      const [wa, wb] = periodRange(f.period, P_REF, f), spentHere = (k) => ALL_TIME(f) || ((spendIn(k, wa, wb) || {}).spend || 0) >= 1;
      const SRX = { B: "bandra", K: "kemps", C: "copper", P: "plash", H: "kenkere" };
      const studioOk = (txt) => (!f.studios.length || f.studios.some((x) => SRX[x] && new RegExp(SRX[x], "i").test(txt))) && (!f.cities.length || f.cities.some((c) => new RegExp(c === "Mumbai" ? "mum|bandra|kemps" : "blr|beng|copper|plash|kenkere", "i").test(txt)));
      if (!f.plats.length || f.plats.includes("M")) for (const [id, s] of Object.entries(M_SPEND)) {
        if (s[0] <= 0 || m.has("M" + id) || !mAd[id] || (f.active && !isActiveAd("M" + id)) || !spentHere("M" + id)) continue; const ad = mAd[id], set = mSet[ad.set] || {}, camp = mCamp[set.camp] || "";
        if (!studioOk(camp + " " + (set.name || ""))) continue;
        m.set("M" + id, { key: "M" + id, plat: "Meta", name: ad.name, camp, set: set.name || "", ctype: CTYPE[ad.type] || "", match: "exact", ls: [] });
      }
      if (!f.plats.length || f.plats.includes("G")) for (const [id, a] of Object.entries(gAd)) {
        if (a.cost <= 0 || m.has("G" + id) || (f.active && !isActiveAd("G" + id)) || !spentHere("G" + id)) continue; const camp = G_CAMPS[a.camp][0];
        if (!studioOk(camp)) continue;
        m.set("G" + id, { key: "G" + id, plat: "Google", name: a.label + " · " + id, camp, set: a.agName, ctype: "Search ad", match: "exact", ls: [] });
      }
    }
    return [...m.values()].map((r) => { const s = stats(r.ls), sp = adSpend(r.key); return Object.assign(r, { s, spend: sp, cac: ALL_TIME(f) && sp && s.conv ? sp / s.conv : null, cpl: ALL_TIME(f) && sp && s.leads ? sp / s.leads : null, roas: ALL_TIME(f) && sp ? s.rev / sp : null }); });
  }
  const SORTERS = { name: (r) => r.name.toLowerCase(), leads: (r) => r.s.leads, trials: (r) => r.s.trials, conv: (r) => r.s.conv, rev: (r) => r.s.rev, spend: (r) => r.spend || 0, cpl: (r) => r.cpl == null ? Infinity : r.cpl, cac: (r) => r.cac == null ? Infinity : r.cac, roas: (r) => r.roas || 0, trate: (r) => r.s.known ? r.s.trials / r.s.known : -1, crate: (r) => r.s.leads ? r.s.conv / r.s.leads : -1 };
  function sortRows(rows, sort) { const [k, d] = sort, fn = SORTERS[k] || SORTERS.leads; return rows.sort((a, b) => { const x = fn(a), y = fn(b); return (x < y ? -1 : x > y ? 1 : 0) * d || b.s.leads - a.s.leads; }); }
  function th(t, k, label, sort, cls = "num") { const on = sort[0] === k; return `<th class="${cls} sortable" data-t="${t}" data-sort="${k}" aria-sort="${on ? (sort[1] > 0 ? "ascending" : "descending") : "none"}">${label}${on ? (sort[1] > 0 ? " ↑" : " ↓") : ""}</th>`; }
  function perfHead(t, sort, first) {
    return `<thead><tr><th class="tcell"><span class="sr">Creative</span></th>${th(t, "name", first, sort, "")}${th(t, "leads", "Leads", sort)}${th(t, "trials", "Trials", sort)}${th(t, "conv", "Conv.", sort)}${th(t, "crate", "Lead → conv.", sort)}${th(t, "rev", "Revenue", sort)}${th(t, "spend", "Spend", sort)}${th(t, "cpl", "CPL", sort)}${th(t, "cac", "CAC", sort)}${th(t, "roas", "ROAS", sort)}</tr></thead>`;
  }
  function perfCells(r, f) {
    const s = r.s, all = ALL_TIME(f);
    return `<td class="num" data-m="leads">${fmt(s.leads)}</td><td class="num" data-m="trials">${fmt(s.trials)}${s.known ? `<span class="muted sm">${pct(s.trials, s.known)}</span>` : ""}</td><td class="num" data-m="conv">${s.conv ? `<b>${s.conv}</b>` : "0"}</td><td class="num" data-m="crate">${s.leads ? pct(s.conv, s.leads) : "–"}</td><td class="num" data-m="rev">${s.rev ? inr(s.rev) : "–"}</td><td class="num" data-m="spend">${all && r.spend != null ? inr(r.spend) : "–"}</td><td class="num" data-m="cpl">${r.cpl != null ? inr(r.cpl) : "–"}</td><td class="num" data-m="cac">${r.cac != null ? `<b>${inr(r.cac)}</b>` : all && r.spend ? '<span class="muted">no conv.</span>' : "–"}</td><td class="num" data-m="roas">${r.roas ? `<span class="${r.roas >= 1 ? "pos" : ""}">${r.roas.toFixed(2)}×</span>` : "–"}</td>`;
  }
  function adsTable(leads, f, sort, q, minLeads) {
    let rows = adRows(leads, f).filter((r) => r.s.leads >= minLeads || (minLeads === 0));
    if (q) { const t = q.toLowerCase(); rows = rows.filter((r) => (r.name + " " + r.camp + " " + r.set).toLowerCase().includes(t)); }
    rows = sortRows(rows, sort);
    rows.forEach((r) => { r.allTime = ALL_TIME(f); VIEW.set(r.key, r); });
    const body = rows.slice(0, 120).map((r) => `<tr${DD("ad", r.key, "leads")}><td class="tcell">${thumb(r.key)}</td><td><div class="adn"><span class="dot d${r.plat[0]}"></span>${esc(r.name)} ${badge(r.match)}${r.ctype ? ` <span class="muted sm">${esc(r.ctype)}</span>` : ""}</div><div class="muted sub2 clip2">${esc(r.camp)} › ${esc(r.set)}</div></td>${perfCells(r, f)}</tr>`).join("");
    return `<table class="flat perf">${perfHead("ads", sort, "Ad")}<tbody>${body || '<tr><td colspan="11" class="muted">No ads match.</td></tr>'}</tbody></table>${rows.length > 120 ? `<p class="muted sm">Showing 120 of ${rows.length} ads. Search to narrow.</p>` : ""}`;
  }
  // Creatives: the same creative (ad name) rolled up across every ad set, campaign and studio that ran it
  function creativeRows(leads, f) {
    const ads = adRows(leads, f), m = new Map();
    for (const r of ads) {
      const gName = r.camp + " · " + r.name.replace(/ · \d+$/, "");
      const k = r.plat + "|" + (r.plat === "Google" ? gName : r.name.replace(/\s+/g, " ").trim().toLowerCase());
      if (!m.has(k)) m.set(k, { ckey: k, name: r.plat === "Google" ? gName : r.name.replace(/\s+/g, " ").trim(), plat: r.plat, ctype: r.ctype, ls: [], spend: null, ads: 0, sets: new Set() });
      const c = m.get(k); c.keys = c.keys || []; c.keys.push(r.key); c.ls.push(...r.ls); c.ads++; c.sets.add(r.set); if (r.spend != null) c.spend = (c.spend || 0) + r.spend;
    }
    return [...m.values()].map((c) => { const s = stats(c.ls); return Object.assign(c, { s, match: "exact", cac: ALL_TIME(f) && c.spend && s.conv ? c.spend / s.conv : null, cpl: ALL_TIME(f) && c.spend && s.leads ? c.spend / s.leads : null, roas: ALL_TIME(f) && c.spend ? s.rev / c.spend : null }); });
  }
  function creativesTable(leads, f, sort, q, minLeads) {
    let rows = creativeRows(leads, f).filter((r) => r.s.leads >= minLeads || minLeads === 0);
    if (q) { const t = q.toLowerCase(); rows = rows.filter((r) => r.name.toLowerCase().includes(t)); }
    rows = sortRows(rows, sort);
    rows.forEach((r) => { r.key = (r.keys || []).find((k) => mediaOf(k)) || (r.keys || [])[0]; r.allTime = ALL_TIME(f); if (r.key && !VIEW.has(r.key)) VIEW.set(r.key, r); });
    const body = rows.slice(0, 80).map((r) => `<tr${DD("cre", r.ckey, "leads")}><td class="tcell">${thumb(r.key)}</td><td><div class="adn"><span class="dot d${r.plat[0]}"></span>${esc(r.name)}</div><div class="muted sub2">${esc(r.ctype || r.plat)} · ${r.ads} ad${r.ads > 1 ? "s" : ""} in ${r.sets.size} ad set${r.sets.size > 1 ? "s" : ""}</div></td>${perfCells(r, f)}</tr>`).join("");
    return `<table class="flat perf">${perfHead("cre", sort, "Creative")}<tbody>${body || '<tr><td colspan="11" class="muted">No creatives match.</td></tr>'}</tbody></table>`;
  }

  function insights(leads, f) {
    const out = [], ads = adRows(leads, f), cre = creativeRows(leads, f), st = stats(leads);
    if (!st.leads) return '<p class="muted">No leads in this view.</p>';
    const convCre = cre.filter((c) => c.s.conv > 0).sort((a, b) => b.s.conv - a.s.conv || b.s.rev - a.s.rev);
    if (convCre.length) { const c = convCre[0]; out.push(`<b>${esc(c.name)}</b> brought the most paying members: ${c.s.conv} conversion${c.s.conv > 1 ? "s" : ""} worth ${inr(c.s.rev)} from ${c.s.leads} leads${c.cac ? `, at ${inr(c.cac)} each` : ""}.`); }
    if (ALL_TIME(f)) {
      const cheap = cre.filter((c) => c.cac && c.s.conv >= 2).sort((a, b) => a.cac - b.cac)[0];
      if (cheap) out.push(`Cheapest creative per paying member with at least 2 conversions: <b>${esc(cheap.name)}</b> at ${inr(cheap.cac)}.`);
      const waste = ads.filter((a) => a.spend && a.s.conv === 0).sort((a, b) => b.spend - a.spend).slice(0, 3);
      if (waste.length) out.push(`Biggest spend with no conversion yet: ${waste.map((a) => `<b>${esc(a.name)}</b> (${inr(a.spend)}, ${a.s.leads} leads)`).join("; ")}.`);
      const hiCpl = ads.filter((a) => a.cpl && a.s.leads >= 5).sort((a, b) => b.cpl - a.cpl)[0];
      if (hiCpl) out.push(`Highest cost per lead among ads with 5+ leads: <b>${esc(hiCpl.name)}</b> at ${inr(hiCpl.cpl)}.`);
    }
    const plat = ["M", "G"].map((k) => [k, stats(leads.filter((l) => l.ch === k))]).filter(([, s]) => s.leads);
    if (plat.length === 2) out.push(`Lead to conversion: Meta ${pct(plat[0][1].conv, plat[0][1].leads)}, Google ${pct(plat[1][1].conv, plat[1][1].leads)}. Lead to trial: Meta ${pct(plat[0][1].trials, plat[0][1].known)}, Google ${pct(plat[1][1].trials, plat[1][1].known)}.`);
    const fmtCnt = {}; for (const l of leads) if (l.conv && l.ctype) { fmtCnt[l.ctype] = fmtCnt[l.ctype] || [0, 0]; fmtCnt[l.ctype][0]++; }
    for (const l of leads) if (l.ctype && fmtCnt[l.ctype]) fmtCnt[l.ctype][1]++;
    const fk = Object.entries(fmtCnt); if (fk.length > 1) out.push(`By Meta format: ${fk.map(([k, v]) => `${esc(k)} ${pct(v[0], v[1])} of leads converted`).join(", ")}.`);
    const md = median(st.cd); if (md != null) out.push(md < 1 ? "Half of converts bought on the day they signed up." : `Half of converts bought within ${Math.round(md)} days of signing up.`);
    if (st.known < st.leads) out.push(`Trial data covers ${fmt(st.known)} of ${fmt(st.leads)} leads so far; the rest have no Momence profile yet or their visits are still loading.`);
    return `<ul class="notes">${out.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  }

  function purchases(leads, snap, state) {
    const items = {}; for (const l of leads) if (l.conv) { const k = l.item || "Unknown"; items[k] = items[k] || [0, 0]; items[k][0]++; items[k][1] += l.rev; }
    const list = Object.entries(items).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10), max = list.length ? list[0][1][0] : 1;
    const ex = (snap && snap.ex) || {}, order = ["qualifies", "used for trial", "intro offer", "single class", "single class booking", "money credits", "retail", "zero value", "not paid"];
    const LBL = { qualifies: "Counted as conversions", "used for trial": "Bought for the trial class", "intro offer": "2 for 1 and intro packs", "single class": "Single class and class credits", "single class booking": "Single class bookings", "money credits": "Money credits", retail: "Retail", "zero value": "Zero value or refunded", "not paid": "Not paid" };
    const exRows = order.filter((k) => ex[k]).map((k) => `<tr><td>${LBL[k]}</td><td class="num">${fmt(ex[k][0])}</td><td class="num muted">${inr(ex[k][1])}</td></tr>`).join("");
    return `<div class="grid2 inner"><div><h3>First purchase of converted leads</h3>${list.map(([k, v]) => `<div class="sb"${DD("item", k, "conv")}><div class="sb-l">${esc(k)}</div><div class="sb-bar"><span class="seg sok" style="width:${(v[0] / max) * 100}%"></span></div><div class="sb-n">${v[0]}</div></div>`).join("") || '<p class="muted">No conversions in this view.</p>'}</div>
      <div><h3>Every sale by any sign-up since 17 Sep</h3><p class="muted sm">All sign-ups and all dates, before the conversion rules, so it doesn't follow the filters or the Momence match.</p><table class="flat"><thead><tr><th>How it was treated</th><th class="num">Sales</th><th class="num">Value</th></tr></thead><tbody>${exRows || '<tr><td colspan="3" class="muted">Sales load with the live data.</td></tr>'}</tbody>${exRows ? `<tfoot><tr class="tot"><td>Total</td><td class="num">${fmt(order.reduce((a, k) => a + (ex[k] ? ex[k][0] : 0), 0))}</td><td class="num">${inr(order.reduce((a, k) => a + (ex[k] ? ex[k][1] : 0), 0))}</td></tr></tfoot>` : ""}</table><p class="muted sm">All studios and dates. Only the first row counts towards conversions and revenue. Single classes and packs bought for the trial count, as in your qualified sales sheet.</p></div></div>`;
  }

  function googleTable(all) {
    const byAg = {};
    for (const l of all) if (l.plat === "Google" && l.setKey && G_AGS[l.setKey.slice(1)]) (byAg[l.setKey.slice(1)] = byAg[l.setKey.slice(1)] || []).push(l);
    const rows = Object.entries(G_AGS).filter(([, [, cid]]) => !P_ACTIVE || isLiveGCamp(cid)).map(([id, [nm, cid]]) => {
      const ads = G_ADS.filter((a) => a[1] === id), cost = ads.reduce((s, a) => s + a[4], 0), clicks = ads.reduce((s, a) => s + a[5], 0), conv = ads.reduce((s, a) => s + a[7], 0), ls = byAg[id] || [], s = stats(ls);
      return { id, cid, camp: G_CAMPS[cid][0], status: G_CAMPS[cid][1], nm, cost, clicks, conv, s };
    }).filter((r) => r.cost > 0 || r.s.leads > 0).sort((a, b) => (a.status === b.status ? b.s.leads - a.s.leads : a.status === "Live" ? -1 : 1));
    return `<table class="flat"><thead><tr><th>Campaign</th><th>Ad group</th><th class="num">Spend</th><th class="num">Clicks</th><th class="num">Real leads</th><th class="num">Conv.</th><th class="num">CAC</th><th class="num">Google's count</th></tr></thead><tbody>${rows.map((r) => `<tr${DD("set", "G" + r.id, "leads")}><td>${esc(r.camp)} <span class="pill ${r.status === "Live" ? "live" : ""}">${r.status}</span></td><td>${esc(r.nm)}</td><td class="num">${inr(r.cost)}</td><td class="num">${fmt(r.clicks)}</td><td class="num"><b>${r.s.leads}</b></td><td class="num">${r.s.conv}</td><td class="num">${r.s.conv ? inr(r.cost / r.s.conv) : "–"}</td><td class="num muted">${r.conv ? r.conv.toFixed(1) : "0"}</td></tr>`).join("")}</tbody></table>`;
  }

  function feed(leads, live) {
    const list = leads.slice(-60).reverse();
    const out = (l) => l.conv ? `<span class="tag ok" title="${esc(l.item)}">bought · ${inr(l.rev)}</span>` : l.trial ? `<span class="tag mid">trial${l.td > 0 ? " +" + l.td + "d" : ""}</span>` : l.known ? '<span class="muted sm">no visit yet</span>' : '<span class="muted sm">–</span>';
    return `<table class="flat feed"><thead><tr><th>Date</th>${live ? "<th>Lead</th>" : ""}<th>Studio</th><th>Platform</th><th>Campaign</th><th>Ad</th><th>Outcome</th></tr></thead><tbody>${list.map((l) => `<tr${DD("lead", l.id, "lead")}><td class="muted nowrap">${l.dy} ${l.date.toLocaleString("en", { month: "short", timeZone: "UTC" })}</td>${live ? `<td>${esc(l.name || "")}<div class="muted sm">${esc(l.cls || "")}</div></td>` : ""}<td>${esc(STUDIOS[l.studio][0])}</td><td><span class="dot d${l.plat[0]}"></span>${l.plat}</td><td class="clip">${esc(l.camp)}</td><td class="clip">${esc(l.ad)} ${badge(l.match)}</td><td class="nowrap">${out(l)}</td></tr>`).join("")}</tbody></table>`;
  }

  // ---------- Momence lead reconciliation ----------
  // Momence website sources: 8082 (Mumbai account) and 11615 (Bengaluru account).
  const MSRC = { 3507: "Abandoned checkout", 267781: "Broadcast Message", 8076: "Client Referral", 7657: "Dashboard", 7658: "Endpoint (API)", 8078: "Enquiry on call", 147016: "Events - Stronger in 30", 8084: "Hosted Class", 10736: "Incoming call", 269681: "Incoming Message/Call", 14288: "Incoming sms", 14729: "Influencer Sign-up", 10737: "Missed call", 8085: "Outdoor Class", 7659: "Paid Meta Ads (FB/Instagram)", 212426: "Physique Kids", 297476: "Referred by MTP", 8083: "Social", 8081: "Social - Facebook", 8080: "Social - Instagram", 8077: "Staff Referral", 17263: "Staff Referral", 213149: "The Amazing Race Signups", 8079: "Walkin", 8082: "Website", 180573: "Website - AC", 100715: "Website - Diwali Detox", 32412: "Website Form", 11969: "Website - Pre/Post Natal", 8075: "WhatsApp Enquiry", 3851: "Abandoned checkout", 267782: "Broadcast Message", 11604: "Client Referral", 11594: "Dashboard", 11595: "Endpoint (API)", 147133: "Events - Stronger in 30", 11605: "Hosted Class", 24850: "Hosted Class", 11598: "Incoming call", 269433: "Incoming Message/Call", 14438: "Incoming sms", 11606: "Influencer Marketing", 11597: "Missed call", 11607: "Other", 11608: "Outdoor Class", 11596: "Paid Meta Ads (FB/Instagram)", 263443: "Plash Pilates", 11609: "Social", 11610: "Social - Facebook", 11611: "Social - Instagram", 11612: "Social Media", 11613: "Staff Referral", 213150: "The Amazing Race Signups", 92183: "the Studio by Copper + Cloves", 11614: "Walkin", 11615: "Website", 100716: "Website - Diwali Detox", 32413: "Website Form", 11616: "WhatsApp Enquiry" };
  const MSK = { p: "Waiting for Momence sync", w: "In Momence", o: "In Momence under another source", x: "Existing Momence client", b: "Earlier Momence lead", a: "Momence lead dated later", y: "Momence profile, no lead", n: "Not found in Momence", u: "Not checked yet" };
  const msKind = (l) => { const c = l.ms || ""; if (!c) return "u"; if (c === "w" || c === "h") return "w"; if (c === "p") return "p"; if (c[0] === "s") return "o"; return c[0]; };
  function msReason(l) {
    const c = l.ms || "";
    if (!c) return "Not checked against Momence yet";
    if (c === "p") return "Signed up after Momence last synced, so it is counted while Momence catches up";
    if (c === "w") return "In Momence as a website lead";
    if (c === "h") return "In Momence as a website lead, under the other city's account";
    if (c === "b") return "Duplicate of an earlier Momence website lead, so Momence kept the older lead and its date";
    if (c === "a") return "Momence recorded the website lead more than 2 days after the sign-up, so it falls in a later period";
    if (c[0] === "s") return "In Momence under another lead source: " + (MSRC[c.slice(1)] || "source " + c.slice(1));
    if (c === "x") return "Already a Momence client, so Momence did not create a new lead";
    if (c === "y") return "Has a Momence profile but no lead record";
    return "Not found in Momence by phone number or email";
  }
  const mwDay = (s) => { const mo = +s.slice(0, 2), dy = +s.slice(2); return new Date(Date.UTC(mo >= 9 ? 2026 : 2027, mo - 1, dy)); };
  // Leads in the view against Momence's website leads for the same window and city
  function recon(all, f, ref, snap) {
    const [a, b] = periodRange(f.period, ref, f), leads = filterLeads(all, Object.assign({}, f, { base: "all" }), ref);
    const cityOk = (h) => { const want = new Set(); if (f.studios.length) f.studios.forEach((s2) => want.add(STUDIOS[s2][1])); if (f.cities.length) f.cities.forEach((c2) => want.add(c2)); return !want.size || want.has(h === "B" ? "Bengaluru" : "Mumbai"); };
    const mw = ((snap && snap.mw) || []).filter((x) => { const d = mwDay(x[0]); return d >= a && d <= b && cityOk(x[1]); });
    const momIn = mw.filter((x) => x[2] && mwDay(x[2]) >= a && mwDay(x[2]) <= b).length, momOther = mw.filter((x) => x[2] && !(mwDay(x[2]) >= a && mwDay(x[2]) <= b)).length, momNone = mw.filter((x) => !x[2]).length;
    const by = {}; leads.forEach((l) => { const k = msKind(l); by[k] = (by[k] || 0) + 1; });
    const src = {}; leads.filter((l) => msKind(l) === "o").forEach((l) => { const n = MSRC[l.ms.slice(1)] || "Other source"; src[n] = (src[n] || 0) + 1; });
    return { leads: leads.length, mom: mw.length, momIn, momOther, momNone, by, src, has: !!(snap && snap.mw), narrowed: leadLevel(f) || f.plats.length > 0 };
  }
  function reconHTML(all, f, ref, snap) {
    const r = recon(all, f, ref, snap);
    if (!r.has) return '<p class="muted">Momence lead data loads with the live view.</p>';
    const row = (lab, n, note, cls, dd) => `<tr class="${cls || ""}"${dd || ""}><td>${lab}</td><td class="num">${fmt(n)}</td><td class="muted sm">${note || ""}</td></tr>`;
    const msdd = (k) => DD("ms", k, "leads");
    const srcTxt = Object.entries(r.src).sort((p, q) => q[1] - p[1]).map(([k2, v]) => `${esc(k2)} ${v}`).join(", ");
    const mt = r.by.w || 0, gap = r.leads - mt, onlyMom = f.base === "mom";
    return `<div class="recon-top"><div><span>${onlyMom ? "Leads counted on this page" : "Unique sign-ups counted"}</span><b>${fmt(onlyMom ? mt : r.leads)}</b><small class="muted sm">${onlyMom ? "matched as Momence website leads" : "one per person, duplicates removed"}</small></div><div><span>${onlyMom ? "All unique sign-ups" : "Matched as Momence website leads"}</span><b>${fmt(onlyMom ? r.leads : mt)}</b><small class="muted sm">${fmt(gap)} ${onlyMom ? "not counted" : "aren't Momence website leads"}, reasons below</small></div><div><span>Momence website leads</span><b>${fmt(r.mom)}</b><small class="muted sm">${fmt(r.mom - r.momIn)} with no sign-up on these pages in this window</small></div></div>
      ${r.narrowed ? '<p class="muted sm">Filters beyond period, studio and city apply to the leads here but not to Momence\'s count, so the two won\'t line up until you clear them.</p>' : ""}
      <div class="scroll"><table class="flat recon"><thead><tr><th>Unique sign-ups in this view</th><th class="num">Leads</th><th>Why</th></tr></thead><tbody>
      ${row("Matched as a Momence website lead", r.by.w || 0, f.base === "mom" ? "The only leads counted while the Count leads switch is on Momence matches" : "In both places", "ok", msdd("w"))}
      ${r.by.p ? row("Waiting for Momence sync", r.by.p, "Signed up after Momence last synced; counted until Momence catches up", "", msdd("p")) : ""}
      ${r.by.x ? row("Already a Momence client", r.by.x, "Momence doesn't open a new lead for an existing client", "", msdd("x")) : ""}
      ${r.by.o ? row("In Momence under another source", r.by.o, srcTxt, "", msdd("o")) : ""}
      ${r.by.b ? row("Duplicate of an earlier Momence lead", r.by.b, "Momence kept the older lead and its date, so it counts in an earlier period", "", msdd("b")) : ""}
      ${r.by.a ? row("Recorded later in Momence", r.by.a, "Momence created the lead more than 2 days after the sign-up", "", msdd("a")) : ""}
      ${r.by.y ? row("Momence profile but no lead record", r.by.y, "Has a member profile in Momence and no lead under any source", "", msdd("y")) : ""}
      ${r.by.n ? row("Not found in Momence", r.by.n, "No Momence lead or client with this phone number or email", "bad", msdd("n")) : ""}
      ${r.by.u ? row("Not checked yet", r.by.u, "Loads with the live view", "", msdd("u")) : ""}
      </tbody><tfoot><tr class="tot"><td>All unique sign-ups</td><td class="num">${fmt(r.leads)}</td><td></td></tr></tfoot></table></div>
      <div class="scroll"><table class="flat recon"><thead><tr><th>Momence website leads in this window</th><th class="num">Leads</th><th>Why</th></tr></thead><tbody>
      ${row("Matched to a sign-up in this window", r.momIn, "The same people as above", "ok")}
      ${r.momOther ? row("Matched to a sign-up in another window", r.momOther, "The person first signed up on these pages earlier or later", "") : ""}
      ${r.momNone ? row("No sign-up on these pages", r.momNone, "Came from another website form or was added in Momence by hand", "") : ""}
      </tbody><tfoot><tr class="tot"><td>Total Momence website leads</td><td class="num">${fmt(r.mom)}</td><td></td></tr></tfoot></table></div>`;
  }
  // ---------- Weekly reconciliation (Overview) ----------
  // Reporting week runs Wednesday to Tuesday. Offset 0 is the week ending on the latest Tuesday on or before the data date.
  function weekRange(ref, off) {
    const t = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate()), back = (new Date(t).getUTCDay() + 5) % 7;
    const end = new Date(t - (back + 7 * (off || 0)) * 864e5);
    return [new Date(+end - 6 * 864e5), end];
  }
  // Why a sign-up is not a Momence website lead, in plain words. Order is most to least actionable.
  const WK_WHY = {
    p: ["Waiting for Momence sync", "Signed up after Momence last synced. Counted now; it will match once Momence catches up."],
    n: ["Not in Momence at all", "No Momence lead or client has this phone number or email. The website form did not reach Momence, or the person typed different contact details."],
    u: ["Not checked yet", "Momence lead data hasn't loaded for this sign-up. It will be checked on the next live refresh."],
    o: ["Logged under another source", "Momence has a lead for this person, but staff created it under a different source (for example WhatsApp or a walk-in), so it isn't counted as a website lead."],
    x: ["Already a Momence client", "The person was already a Momence client before signing up, so Momence didn't open a new lead."],
    b: ["Earlier website lead kept", "The person was already a Momence website lead from an earlier sign-up. Momence kept the older lead, so it counts in an earlier week."],
    a: ["Website lead created late", "Momence created the website lead more than 2 days after the sign-up, so it lands in a later week."],
    y: ["Profile but no lead", "The person has a Momence profile but no lead record under any source."]
  };
  // Where each lead stands now. Buckets don't overlap, so they add up to the lead count.
  const OUTB = [["sched", "Trials scheduled"], ["done", "Trials completed"], ["disq", "Disqualified"], ["unr", "Unresponsive/unreachable"], ["conv", "Converted"], ["lost", "Lost"], ["open", "Open"]];
  const OUTB_DEF = { sched: "Trial scheduled or rescheduled in Momence and not attended yet.", done: "Attended a trial (checked in) or Momence stage says trial completed, and hasn't bought yet.", disq: "Can't be worked: invalid contact, proximity issues, not interested, language barrier, timings not suitable, outside the city or wanted virtual classes.", unr: "Did not answer, unresponsive or unreachable.", conv: "Bought a qualifying pack or membership, or Momence stage is Membership sold.", lost: "Dropped or marked lost.", open: "Still being worked: new enquiry, initial contact, intro message sent, shared pricing or schedule, asked to call back, currently travelling, or no stage set." };
  function outBucket(l) {
    const g = stageGroup(l.stage);
    if (l.conv || g === "Converted") return "conv";
    if (l.trial || g === "Trial completed") return "done";
    return { "Trial scheduled": "sched", Disqualified: "disq", "Unresponsive/unreachable": "unr", Lost: "lost" }[g] || "open";
  }
  // Cell keys used by weekly drill-down: M, G, P (Meta+Google), bm/bx backend, mm/mx Momence, r<kind> reason, o<bucket><plat>
  function wkPick(l, k) {
    if (k === "A") return true;
    if (k === "M" || k === "G") return l.ch === k;
    if (l.ch !== "M" && l.ch !== "G") return false;
    const mk = msKind(l);
    if (k === "P") return true;
    if (k === "bm") return mk !== "n" && mk !== "u";
    if (k === "bx") return mk === "n" || mk === "u";
    if (k === "mm") return mk === "w";
    if (k === "mx") return mk !== "w";
    if (k[0] === "r") return mk === k.slice(1);
    return true;
  }
  function wkLeads(all, f, a, b) { const fb = Object.assign({}, f, { base: "all", momence: [] }); return all.filter((l) => l.date >= a && l.date <= b && matchNonDate(l, fb)); }
  function weeklyCounts(ls) {
    const r = { M: 0, G: 0, P: 0, bm: 0, bx: 0, mm: 0, mx: 0, why: {}, src: {} };
    for (const l of ls) {
      if (l.ch !== "M" && l.ch !== "G") continue;
      r[l.ch]++; r.P++;
      const k = msKind(l);
      if (k === "n" || k === "u") r.bx++; else r.bm++;
      if (k === "w") r.mm++; else { r.mx++; r.why[k] = (r.why[k] || 0) + 1; if (k === "o") { const n = MSRC[l.ms.slice(1)] || "other source"; r.src[n] = (r.src[n] || 0) + 1; } }
    }
    return r;
  }
  // Source x outcome table. dd(bucket, plat) returns the drill attribute for a cell.
  function srcOutcomeHTML(ls, dd) {
    const plats = ["M", "G", "O"].filter((p) => ls.some((l) => l.ch === p));
    const cnt = (sub) => { const c = { n: sub.length }; OUTB.forEach(([k]) => (c[k] = 0)); sub.forEach((l) => c[outBucket(l)]++); return c; };
    const cell = (c, k, p, tot) => `<td class="num"><span class="ddk"${dd(k, p)} tabindex="0">${fmt(c[k])}</span>${k !== "n" && tot ? `<span class="muted sm">${pct(c[k], tot)}</span>` : ""}</td>`;
    const row = (lab, c, p, cls) => `<tr class="${cls || ""}"><td class="wk-first">${p && p !== "A" ? `<span class="dot d${p}"></span>` : ""}${lab}</td>${cell(c, "n", p)}${OUTB.map(([k]) => cell(c, k, p, c.n)).join("")}</tr>`;
    const body = plats.map((p) => row(PLAT[p], cnt(ls.filter((l) => l.ch === p)), p)).join("");
    return `<div class="scroll"><table class="flat wk wk-out"><thead><tr><th class="wk-first">Source</th><th class="num">Leads</th>${OUTB.map(([k, h]) => `<th class="num" title="${esc(OUTB_DEF[k])}">${h}</th>`).join("")}</tr></thead><tbody>${body || '<tr><td colspan="8" class="muted">No leads in this view.</td></tr>'}</tbody><tfoot>${row("All sources", cnt(ls), "A", "tot")}</tfoot></table></div>
      <p class="muted sm wk-legend">${OUTB.map(([k, h]) => `<b>${h}:</b> ${esc(OUTB_DEF[k])}`).join(" ")} Each lead sits in one column, so the columns add up to Leads.</p>`;
  }
  // Legitimate reasons Momence has no website lead for a sign-up: these leads are left out, not counted as a gap.
  const WK_LEGIT = new Set(["o", "x", "b", "a", "y"]);
  const WK_DIMS = {
    day: ["Day", (l) => isoDay(l.date), (k) => new Date(k + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })],
    studio: ["Studio", (l) => l.studio, (k) => (STUDIOS[k] || [k])[0]],
    city: ["City", (l) => cityOf(l), (k) => k],
    plat: ["Platform", (l) => l.ch, (k) => PLAT[k] || k],
    camp: ["Campaign", (l) => l.campKey || "", (k, l) => (l && l.camp) || "No campaign"],
    set: ["Ad set or ad group", (l) => l.setKey || "", (k, l) => (l && l.set) || "No ad set"],
    sgroup: ["Stage group", (l) => stageGroup(l.stage), (k) => k],
    stage: ["Momence stage", (l) => l.stage, (k) => k]
  };
  const wkDimOk = (l, dim, key) => !dim || String(WK_DIMS[dim][1](l)) === String(key);
  function wkPickFull(l, parts) {
    const [x, y, k] = parts, d = isoDay(l.date);
    if (d < x || d > y) return false;
    for (let i = 3; i + 1 < parts.length; i += 2) if (!wkDimOk(l, parts[i], parts[i + 1])) return false;
    if (k[0] === "o") { const p = k.slice(-1); return (p === "A" || l.ch === p) && (P_BASIS !== "mom" || msKind(l) === "w" || msKind(l) === "p") && outBucket(l) === k.slice(1, -1); }
    if (l.ch !== "M" && l.ch !== "G") return false;
    const mk = msKind(l);
    return { M: () => l.ch === "M" && (mk === "w" || mk === "p" || P_BASIS !== "mom"), G: () => l.ch === "G" && (mk === "w" || mk === "p" || P_BASIS !== "mom"), P: () => mk === "w" || mk === "p" || P_BASIS !== "mom", S: () => true, L: () => WK_LEGIT.has(mk), U: () => !WK_LEGIT.has(mk) && mk !== "w" && mk !== "p" }[k] ? { M: () => l.ch === "M" && (mk === "w" || mk === "p" || P_BASIS !== "mom"), G: () => l.ch === "G" && (mk === "w" || mk === "p" || P_BASIS !== "mom"), P: () => mk === "w" || mk === "p" || P_BASIS !== "mom", S: () => true, L: () => WK_LEGIT.has(mk), U: () => !WK_LEGIT.has(mk) && mk !== "w" && mk !== "p" }[k]() : k[0] === "r" ? mk === k.slice(1) : true;
  }
  function wkRow(ls) {
    const c = { M: 0, G: 0, P: 0, S: 0, L: 0, U: 0, W: 0, why: {}, src: {} };
    for (const l of ls) {
      if (l.ch !== "M" && l.ch !== "G") continue;
      const k = msKind(l); c.S++;
      if (P_BASIS !== "mom") { c.P++; c[l.ch]++; }
      if (k === "w" || k === "p") { c.W++; if (P_BASIS === "mom") { c.P++; c[l.ch]++; } if (k === "p") c.why.p = (c.why.p || 0) + 1; } else { (WK_LEGIT.has(k) ? c.L++ : c.U++); c.why[k] = (c.why[k] || 0) + 1; if (k === "o") { const n = MSRC[l.ms.slice(1)] || "other source"; c.src[n] = (c.src[n] || 0) + 1; } }
    }
    return c;
  }
  const wkWhyText = (c) => Object.keys(WK_WHY).filter((k) => c.why[k]).map((k) => `${c.why[k]} ${WK_WHY[k][0].toLowerCase()}${k === "o" && Object.keys(c.src).length ? " (" + Object.entries(c.src).map(([s2, v]) => s2 + " " + v).join(", ") + ")" : ""}`).join(" · ");
  function wkState(state) { const u = state.ui; u.wk = u.wk || 0; if (!u.wkDims || !u.wkDims.length) u.wkDims = ["city", "stage"]; u.wkQ = u.wkQ || ""; u.wkHide = u.wkHide !== false; return u; }
  function weeklyModel(state) {
    const u = wkState(state), { all, f, ref, snap } = state, [a, b] = weekRange(ref, u.wk), ls = wkLeads(all, f, a, b), rng = isoDay(a) + "|" + isoDay(b);
    // Rows are every combination of the chosen dimensions. All but the last become nested groups with subtotals.
    const dims = u.wkDims.filter((k) => WK_DIMS[k]), DS = dims.map((k) => WK_DIMS[k]), leaf = DS[DS.length - 1], onlyDay = dims.length === 1 && dims[0] === "day";
    const m = new Map();
    for (const l of ls) { if (l.ch !== "M" && l.ch !== "G") continue; const ks = DS.map((D) => String(D[1](l))), key = ks.join("\u0001"); if (!m.has(key)) m.set(key, { ks, ls: [] }); m.get(key).ls.push(l); }
    if (onlyDay) for (let d = +a; d <= +b; d += 864e5) { const k1 = isoDay(new Date(d)); if (!m.has(k1)) m.set(k1, { ks: [k1], ls: [] }); }
    // Momence website leads are known by day and city only
    const mwOk = !!(snap && snap.mw) && dims.every((k) => k === "day" || k === "city");
    const cityOk = (h) => { const want = new Set(); f.studios.forEach((s2) => want.add(STUDIOS[s2][1])); f.cities.forEach((c2) => want.add(c2)); return !want.size || want.has(h === "B" ? "Bengaluru" : "Mumbai"); };
    const mw = mwOk ? snap.mw.filter((x) => { const d = mwDay(x[0]); return d >= a && d <= b && cityOk(x[1]); }) : [];
    const mwKey = (x, k) => (k === "day" ? isoDay(mwDay(x[0])) : x[1] === "B" ? "Bengaluru" : "Mumbai");
    const hasDay = dims.includes("day"), dayI = dims.indexOf("day");
    const q = u.wkQ.toLowerCase(), rows = [], meta = [];
    const ordered = [...m.values()].sort((x, y) => (hasDay ? (x.ks[dayI] < y.ks[dayI] ? -1 : x.ks[dayI] > y.ks[dayI] ? 1 : 0) : 0) || y.ls.length - x.ls.length);
    for (const r of ordered) {
      const c = wkRow(r.ls), l0 = r.ls[0], labs = DS.map((D, i) => D[2](r.ks[i], l0));
      if (u.wkHide && !c.S && !onlyDay) continue;
      if (q && !labs.join(" ").toLowerCase().includes(q)) continue;
      const mws = mwOk ? mw.filter((x) => dims.every((k, i) => mwKey(x, k) === r.ks[i])) : null;
      const momIn = mws ? mws.filter((x) => x[2] && mwDay(x[2]) >= a && mwDay(x[2]) <= b).length : null;
      rows.push([labs[labs.length - 1]].concat(labs.slice(0, -1)).concat([c.M, c.G, c.P, c.W, c.S, c.L, c.U, c.S ? (P_BASIS === "mom" ? c.P / (c.S - c.L || 1) : (c.S - c.L - c.U) / (c.S - c.L || 1)) : null, mws ? mws.length : null, mws ? mws.length - momIn : null, wkWhyText(c)]));
      const dk = [rng.split("|")[0], rng.split("|")[1], "P"].concat(...dims.map((k, i) => [k, r.ks[i]])).join("|");
      const g = {}; dims.slice(0, -1).forEach((k, i) => { g[DS[i][0]] = { d: "wk", v: [rng.split("|")[0], rng.split("|")[1], "P"].concat(...dims.slice(0, i + 1).map((k2, j) => [k2, r.ks[j]])).join("|"), m: "leads" }; });
      meta.push({ dd: { d: "wk", v: dk, m: "leads" }, g });
    }
    const cols = [{ h: leaf[0], t: "text", w: 22, group: false }].concat(DS.slice(0, -1).map((D) => ({ h: D[0], t: "text", w: 18 }))).concat([
      { h: "Meta leads", t: "int" }, { h: "Google leads", t: "int" }, { h: "Platform leads", t: "int" }, { h: "Momence leads", t: "int" }, { h: "Sign-ups (backend)", t: "int" },
      { h: "Left out, legitimate", t: "int" }, { h: "Unexplained gap", t: "int" }, { h: "Match rate", t: "pct", nosum: true },
      { h: "Momence website leads", t: "int", hide: !mwOk }, { h: "Momence, no sign-up", t: "int", hide: !mwOk }, { h: "Reasons", t: "text", w: 60, group: false }]);
    return { title: "Weekly lead reconciliation", firstLabel: leaf[0], cols, rows, meta, sum: true, range: [a, b], ls, mwOk, groups: DS.slice(0, -1).map((D) => D[0]) };
  }
  const WK_TIP = {
    "Meta leads": "Meta leads under the Count switch: Momence website leads, or every Meta sign-up for Platform and Backend", "Google leads": "Google leads under the Count switch: Momence website leads, or every Google sign-up for Platform and Backend", "Platform leads": "Meta plus Google under the Count switch at the top. This is the number every other table uses.",
    "Momence leads": "Sign-ups that are Momence website leads (Mumbai 8082, Bengaluru 11615), including ones waiting for the next Momence sync. Counted whatever the Count switch says.", "Sign-ups (backend)": "Every unique Meta and Google sign-up on the website, before checking Momence", "Left out, legitimate": "Sign-ups Momence rightly doesn't show as a new website lead: existing clients, leads logged under another source, earlier or late website leads, profiles without a lead",
    "Unexplained gap": "Sign-ups with no Momence record at all, or not checked yet. These need follow-up.", "Match rate": "Platform leads divided by sign-ups after leaving out the legitimate cases",
    "Momence website leads": "All Momence website-source leads created on these days (Mumbai 8082, Bengaluru 11615), from any form. Shown by day or city only.", "Momence, no sign-up": "Momence website leads with no sign-up on these pages in this week", Reasons: "Why each left-out sign-up isn't a Momence website lead"
  };
  function weeklyCtlHTML(state) {
    const u = wkState(state), [a, b] = weekRange(state.ref, u.wk);
    const dfmt = (d) => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    const opt = (v, lab, sel) => `<option value="${v}"${sel ? " selected" : ""}>${esc(lab)}</option>`;
    return `<div class="wk-bar"><div class="wk-nav"><button class="wk-btn" data-wk="${u.wk + 1}" aria-label="Previous week">‹</button><span class="wk-range"><small>Reporting week</small>${dfmt(a)} – ${dfmt(b)}</span><button class="wk-btn" data-wk="${Math.max(0, u.wk - 1)}"${u.wk ? "" : " disabled"} aria-label="Next week">›</button>${u.wk ? '<button class="wk-link" data-wk="0">Latest</button>' : ""}</div>
      <div class="wk-ctl"><div class="gb-build"><span class="gb-lab">Group by</span>${u.wkDims.map((k, i) => `${i ? '<span class="gb-arr">›</span>' : ""}<span class="gb-chip"><em>${i + 1}</em>${esc(WK_DIMS[k][0])}${i ? `<button data-wkup="${i}" title="Move up" aria-label="Move ${esc(WK_DIMS[k][0])} up">↑</button>` : ""}${u.wkDims.length > 1 ? `<button data-wkdel="${i}" title="Remove" aria-label="Remove ${esc(WK_DIMS[k][0])}">×</button>` : ""}</span>`).join("")}${Object.keys(WK_DIMS).some((k) => !u.wkDims.includes(k)) ? `<select id="wkadd" class="gb-add" aria-label="Add a grouping"><option value="">+ Add level</option>${Object.entries(WK_DIMS).filter(([k]) => !u.wkDims.includes(k)).map(([k, d]) => opt(k, d[0], false)).join("")}</select>` : ""}<span class="gb-pre">${[["Stage by city", ["city", "stage"]], ["By day", ["day"]], ["Platform › campaign", ["plat", "camp"]], ["Studio › stage group", ["studio", "sgroup"]]].map(([lab, d]) => `<button class="gb-p${d.join() === u.wkDims.join() ? " on" : ""}" data-wkpre="${d.join()}">${lab}</button>`).join("")}</span></div>
      <label class="wk-q"><span>Filter rows</span><input id="wkq" type="search" placeholder="Type to filter…" value="${esc(u.wkQ)}"></label>
      <label class="wk-chk"><input type="checkbox" id="wkhide"${u.wkHide ? " checked" : ""}> Hide empty rows</label></div></div>`;
  }
  function weeklyHTML(state) {
    const u = wkState(state), model = weeklyModel(state), [a, b] = model.range, prevState = Object.assign({}, state, { ui: Object.assign({}, u, { wk: u.wk + 1 }) });
    const tot = wkRow(model.ls), prev = wkRow(weeklyModel(prevState).ls), rng = isoDay(a) + "|" + isoDay(b);
    const ddw = (k) => DD("wk", rng + "|" + k, "leads");
    const delta = (cur, was) => { if (!was) return '<small class="muted">no leads the week before</small>'; const ch = (cur - was) / was; return `<small class="${ch >= 0 ? "wk-up" : "wk-dn"}">${ch >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(ch * 100))}% vs previous week</small>`; };
    const tile = (lab, val, sub, k, cls) => `<button class="wk-k ${cls || ""}"${k ? ddw(k) : ""}><span>${lab}</span><b>${val}</b>${sub}</button>`;
    const legitTop = Object.keys(WK_WHY).filter((k) => WK_LEGIT.has(k) && tot.why[k]).sort((p, q) => tot.why[q] - tot.why[p]).map((k) => `${tot.why[k]} ${WK_WHY[k][0].toLowerCase()}`).slice(0, 2).join(", ");
    const kp = `<div class="wk-ks">${tile("Platform leads", fmt(tot.P), delta(tot.P, prev.P), "P", "hero")}${tile("Meta / Google", `${fmt(tot.M)}<em>/</em>${fmt(tot.G)}`, `<small class="muted">${pct(tot.M, tot.P)} from Meta</small>`, "P")}${tile("Sign-ups (backend)", fmt(tot.S), `<small class="muted">${fmt(tot.S - tot.P)} not counted</small>`, "S")}${tile("Left out, legitimate", fmt(tot.L), `<small class="muted">${esc(legitTop || "none")}</small>`, "L")}${tile("Unexplained gap", fmt(tot.U), tot.U ? '<small class="wk-dn">needs follow-up</small>' : '<small class="wk-up">nothing unexplained</small>', "U", tot.U ? "bad" : "good")}</div>`;
    // reuse the grid for sorting and grouping; add tooltips to headers
    const gu = gridUI(state, "weekly"), sig = model.groups.join("|"); if (gu.sig !== sig) { gu.g = model.groups.slice(); gu.sig = sig; gu.flip = {}; gu.closedAll = false; }
    let grid = gridHTML("weekly", model, state);
    for (const [h, tip] of Object.entries(WK_TIP)) grid = grid.split(`title="${esc(h)}"`).join(`title="${esc(tip)}"`);
    const why = Object.keys(WK_WHY).filter((k) => tot.why[k]);
    const chips = why.length ? `<div class="wk-why">${why.map((k) => `<button class="wk-r ${WK_LEGIT.has(k) || k === "p" ? "" : "bad"}"${ddw("r" + k)} title="${esc(WK_WHY[k][1])}"><b>${fmt(tot.why[k])}</b>${esc(WK_WHY[k][0])}<small>${k === "p" ? "counted · awaiting sync" : WK_LEGIT.has(k) ? "legitimate · left out" : "unexplained"}</small></button>`).join("")}</div>` : "";
    return `${kp}<div class="wk-table">${grid}</div>${chips}
      <p class="muted sm wk-legend">Momence is the source of truth: a lead counts only if it is a Momence website lead. Sign-ups Momence rightly doesn't show (existing clients, leads under another source, earlier or late website leads) are left out; anything else is an unexplained gap. Hover a column header for its definition; tap a row, tile or reason for the leads behind it.</p>
      <h3 class="wk-h">Where this week's ${P_BASIS === "mom" ? "Momence leads" : P_BASIS === "plat" ? "platform leads" : "sign-ups"} stand now, by source</h3>
      ${srcOutcomeHTML(model.ls.filter((l) => P_BASIS !== "mom" || msKind(l) === "w" || msKind(l) === "p"), (k, p) => ddw("o" + k + (p || "A")))}`;
  }

  function quality(all, snap) {
    const metaNoId = all.filter((l) => l.plat === "Meta" && l.match !== "exact"), tmpl = all.filter((l) => l.campKey === "M{}").length, noUtm = all.filter((l) => l.campKey === "M-").length;
    const gExact = all.filter((l) => l.plat === "Google" && l.match === "exact").length, noMem = all.filter((l) => !l.hasMember).length;
    const when = (x) => x ? new Date(x).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "not yet";
    return `<ul class="notes">
      <li><b>How a conversion is counted.</b> A lead converts when the same Momence member (by member id, or email when there is none) makes a qualified purchase on or after the day they signed up: payment succeeded, value above zero, and not retail, money credits, 2 for 1, intro or complimentary offers. This matches the Qualified Sales sheet, so single classes and packs bought for the trial count. In a period that has ended, a lead counts as converted only if they bought by its last day; leads who bought later show in the detail panel.</li>
      <li><b>Spend for a period</b> is estimated when the view is shorter than the full span: Meta spend is spread evenly over the days each ad ran, and Google spend follows each campaign's daily cost.</li>
      <li><b>Trials</b> are the first checked-in class on or after the sign-up day, from each member's Momence visit history. Sales synced ${when(snap && snap.ss)}, visits synced ${when(snap && snap.bs)}; both refresh every 3 hours.</li>
      <li><b>${fmt(noMem)} leads have no Momence member id</b>, so they can only be matched to a sale by email. If they bought under another email, they won't show as converted.</li>
      <li><b>Spend</b> is lifetime per ad: Meta ${typeof M_SPEND_SOURCE !== "undefined" ? "straight from Meta" : "from the Creative Performance sheet"} up to ${esc(M_SPEND_THROUGH)}, Google from the Google Ads account. Shorter periods use the spread described above.</li>
      <li><b>Google's live campaigns still tag links with the old campaign names</b>, so this view uses the Google click id instead (${fmt(gExact)} leads matched exactly).</li>
      <li><b>${fmt(metaNoId.length)} Meta leads have no ad id</b>; ${fmt(tmpl)} arrived with the URL template unfilled and ${fmt(noUtm)} with no tags at all.</li>
    </ul>`;
  }

  // ---------- compare periods side by side ----------
  // Each period is a preset (follows today) or fixed dates. All other page filters apply to every period.
  const CMP_MAX = 6, CMP_COL = ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#0ea5e9"];
  // key: [label, type, better direction (1 up, -1 down, 0 neutral), value from stats, scales with days, group]
  const CMP_M = {
    leads: ["Leads", "int", 1, (s) => s.leads, true, "f"], trials: ["Trials attended", "int", 1, (s) => s.trials, true, "f"],
    trate: ["Lead to trial", "pct", 1, (s) => (s.known ? s.trials / s.known : null), false, "f"], conv: ["Converted", "int", 1, (s) => s.conv, true, "f"],
    crate: ["Lead to conversion", "pct", 1, (s) => (s.leads ? s.conv / s.leads : null), false, "f"], rev: ["Revenue", "inr", 1, (s) => s.rev, true, "f"],
    spend: ["Spend", "inr", 0, (s) => s.spend, true, "c"], cpl: ["Cost per lead", "inr", -1, (s) => (s.leads && s.spend ? s.spend / s.leads : null), false, "c"],
    cac: ["Cost per conversion", "inr", -1, (s) => (s.conv && s.spend ? s.spend / s.conv : null), false, "c"], roas: ["ROAS", "x", 1, (s) => (s.spend ? s.rev / s.spend : null), false, "c"],
    sched: ["Trials scheduled", "int", 1, (s) => s.ob.sched, true, "o"], done: ["Trials completed", "int", 1, (s) => s.ob.done, true, "o"], disq: ["Disqualified", "int", -1, (s) => s.ob.disq, true, "o"],
    unr: ["Unresponsive/unreachable", "int", -1, (s) => s.ob.unr, true, "o"], open: ["Open", "int", 0, (s) => s.ob.open, true, "o"], lost: ["Lost", "int", -1, (s) => s.ob.lost, true, "o"]
  };
  const CMP_GRP = { f: "Funnel", c: "Cost and return", o: "Where leads stand" };
  const CMP_DEF_M = ["leads", "trials", "trate", "conv", "crate", "rev", "spend", "cpl", "cac", "roas"];
  const CMP_BY = { none: "None", plat: "Platform", city: "City", studio: "Studio", sgroup: "Stage group", camp: "Campaign" };
  const CMP_CH = { leads: "Leads", trials: "Trials", conv: "Converted", rev: "Revenue" };
  const CMP_PRE = {
    wk: ["This week vs last week", () => [{ p: "wk" }, { p: "lw" }], 1],
    mo: ["This month vs last month", () => [{ p: "mtd" }, { p: "lm" }], 1],
    mtd: ["Month to date vs same days last month", (ref) => { const e = periodRange("7", ref)[1], y = e.getUTCFullYear(), m = e.getUTCMonth(), d = e.getUTCDate(), last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return [{ p: "mtd" }, { p: "custom", from: isoDay(new Date(Date.UTC(y, m - 1, 1))), to: isoDay(new Date(Date.UTC(y, m - 1, Math.min(d, last)))) }]; }, 1],
    d7: ["Last 7 days vs the 7 before", (ref) => [{ p: "7" }, cmpShift({ p: "7" }, ref, 1)], 1],
    d30: ["Last 30 days vs the 30 before", (ref) => [{ p: "30" }, cmpShift({ p: "30" }, ref, 1)], 1],
    w4: ["Last 4 reporting weeks", (ref) => [3, 2, 1, 0].map((i) => { const [a, b] = weekRange(ref, i + 1); return { p: "custom", from: isoDay(a), to: isoDay(b) }; }), 0],
    m3: ["Last 3 full months", (ref) => [3, 2, 1].map((i) => { const e = periodRange("7", ref)[1]; return { p: "custom", from: isoDay(new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() - i, 1))), to: isoDay(new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() - i + 1, 0))) }; }), 0]
  };
  const CMP_KEEP = ["per", "base", "delta", "vs", "norm", "by", "byM", "top", "bsort", "share", "view", "heat", "hl", "bars", "m", "chartM", "cum"];
  const cmpRange = (pd, ref) => periodRange(pd.p, ref, pd);
  function cmpShift(pd, ref, n) { const [a, b] = cmpRange(pd, ref), len = Math.round((b - a) / 864e5) + 1; return { p: "custom", from: isoDay(new Date(+a - n * len * 864e5)), to: isoDay(new Date(+b - n * len * 864e5)) }; }
  function cmpSaved() { try { return JSON.parse(localStorage.getItem("p57.cmpViews") || "[]"); } catch (e) { return []; } }
  function cmpSave(list) { try { localStorage.setItem("p57.cmpViews", JSON.stringify(list)); return true; } catch (e) { return false; } }
  function cmpState(state) {
    const u = state.ui;
    if (!u.cmp) u.cmp = { per: CMP_PRE.wk[1](state.ref), base: 1, delta: "pct", vs: "base", norm: false, by: "none", byM: "leads", top: 8, bsort: "size", share: false, view: "table", heat: true, hl: true, bars: true, m: CMP_DEF_M.slice(), chartM: "leads", cum: false, menu: "", pre: "wk" };
    const c = u.cmp; if (c.base >= c.per.length) c.base = 0; return c;
  }
  const cmpDays = (a, b) => Math.round((b - a) / 864e5) + 1;
  const DFMT = { day: "numeric", month: "short", timeZone: "UTC" };
  const cmpLabel = (pd, ref) => { const [a, b] = cmpRange(pd, ref); return pd.p !== "custom" ? PERIODS[pd.p] : a.getUTCDate() === 1 && new Date(+b + 864e5).getUTCDate() === 1 && a.getUTCMonth() === b.getUTCMonth() ? a.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) : +a === +b ? a.toLocaleDateString("en-IN", DFMT) : `${a.toLocaleDateString("en-IN", DFMT)} – ${b.toLocaleDateString("en-IN", DFMT)}`; };
  const cmpSpan = (a, b) => `${a.toLocaleDateString("en-IN", DFMT)} – ${b.toLocaleDateString("en-IN", Object.assign({ year: "numeric" }, DFMT))}`;
  function cmpStats(ls, f, ref) {
    const s = stats(ls); s.spend = periodSpend(ls, f, ref); s.ob = { sched: 0, done: 0, disq: 0, unr: 0, conv: 0, lost: 0, open: 0 };
    for (const l of ls) s.ob[outBucket(l)]++; return s;
  }
  function cmpModel(state) {
    const c = cmpState(state), { all, f, ref } = state, key = c.by !== "none" ? WK_DIMS[c.by][1] : null;
    return c.per.map((pd, i) => {
      const [a, b] = cmpRange(pd, ref), pf = Object.assign({}, f, { period: "custom", from: isoDay(a), to: isoDay(b) }), ls = filterLeads(all, pf, ref);
      const r = { pd, i, a, b, ls, days: cmpDays(a, b), label: cmpLabel(pd, ref), s: cmpStats(ls, pf, ref), seg: new Map(), names: new Map(), col: CMP_COL[i % CMP_COL.length] };
      if (key) { const g = new Map(); for (const l of ls) { const k = String(key(l)); if (!g.has(k)) { g.set(k, []); r.names.set(k, WK_DIMS[c.by][2](k, l)); } g.get(k).push(l); } for (const [k, v] of g) r.seg.set(k, cmpStats(v, Object.assign({}, pf, c.by === "camp" ? { camps: [k] } : {}), ref)); }
      return r;
    });
  }
  const cpVal = (c, r, m, s) => { const d = CMP_M[m], v = s ? d[3](s) : null; return v != null && c.norm && d[4] ? v / r.days : v; };
  function cmpFmt(v, t, norm) {
    if (v == null || !isFinite(v)) return "–";
    if (t === "pct") return (v * 100).toFixed(1).replace(/\.0$/, "") + "%";
    if (t === "x") return v.toFixed(2) + "×";
    if (t === "inr") return "₹" + (norm && Math.abs(v) < 100 ? v.toFixed(1) : Math.round(v).toLocaleString("en-IN"));
    return norm ? (Math.abs(v) < 10 ? v.toFixed(2) : v.toFixed(1)) : Math.round(v).toLocaleString("en-IN");
  }
  // Which column each column is measured against
  const cmpRefIdx = (c, i) => (c.vs === "prev" ? i - 1 : i === c.base ? -1 : c.base);
  // Change of v against bv: text, tone (up good / dn bad / "" neutral) and strength 0–1 for the heatmap
  function cmpChange(c, m, v, bv) {
    if (v == null || bv == null || !isFinite(v) || !isFinite(bv)) return null;
    const d = CMP_M[m], diff = v - bv, rel = bv ? diff / Math.abs(bv) : null;
    if (Math.abs(diff) < 1e-9) return { txt: "no change", tone: "eq", k: 0, arr: "" };
    const tone = d[2] === 0 ? "" : (diff > 0) === (d[2] > 0) ? "up" : "dn", arr = diff > 0 ? "▲" : "▼";
    const p = d[1] === "pct" ? `${Math.abs(diff * 100).toFixed(1).replace(/\.0$/, "")} pts` : rel == null ? "new" : `${Math.abs(Math.round(rel * 100))}%`;
    const a = cmpFmt(Math.abs(diff), d[1] === "pct" ? "int" : d[1], c.norm && d[4]);
    const txt = c.delta === "abs" && d[1] !== "pct" ? a : c.delta === "both" && d[1] !== "pct" ? `${p} · ${a}` : c.delta === "idx" ? (bv ? String(Math.round((v / bv) * 100)) : "–") : p;
    return { txt, tone, arr: c.delta === "idx" ? "" : arr, k: Math.min(1, Math.abs(rel == null ? 1 : rel) / (d[1] === "pct" ? 0.3 : 0.6)) };
  }
  const cmpChip = (ch) => (ch ? `<small class="cp-d ${ch.tone}">${ch.arr ? ch.arr + " " : ""}${esc(ch.txt)}</small>` : "");
  const cmpTint = (c, ch) => (c.heat && ch && ch.tone && ch.tone !== "eq" ? ` style="--hk:${Math.round(3 + ch.k * 13)}%"` : "");
  function cmpRowHTML(c, rows, m, getS, label, cls, tot) {
    const d = CMP_M[m], vals = rows.map((r) => cpVal(c, r, m, getS(r))), fin = vals.filter((v) => v != null && isFinite(v));
    const max = Math.max(0, ...fin.map(Math.abs)), hi = fin.length > 1 && d[2] ? (d[2] > 0 ? Math.max(...fin) : Math.min(...fin)) : null, lo = fin.length > 1 && d[2] ? (d[2] > 0 ? Math.min(...fin) : Math.max(...fin)) : null;
    const cells = vals.map((v, i) => {
      const ri = cmpRefIdx(c, i), ch = ri >= 0 && c.delta !== "off" ? cmpChange(c, m, v, vals[ri]) : null;
      const mark = c.hl && hi !== lo && v != null ? (v === hi ? " best" : v === lo ? " worst" : "") : "";
      const bar = c.bars && v != null && max ? `<i class="cp-bar" style="width:${(Math.abs(v) / max) * 100}%;background:${rows[i].col}"></i>` : "";
      const sh = tot && c.share && d[4] && v != null ? (() => { const t = cpVal(c, rows[i], m, rows[i].s); return t ? `<small class="cp-sh">${Math.round((v / t) * 100)}% of total</small>` : ""; })() : "";
      return `<td class="num${mark}${i === c.base && c.vs === "base" ? " base" : ""}${ch && ch.tone ? " h" + ch.tone : ""}"${cmpTint(c, ch)}><span class="cp-v">${cmpFmt(v, d[1], c.norm && d[4])}</span>${bar}${cmpChip(ch)}${sh}</td>`;
    }).join("");
    return `<tr class="${cls || ""}"><th class="l" scope="row" title="${esc(METRIC[m] ? METRIC[m][1] : d[0])}">${label}</th>${cells}</tr>`;
  }
  // Small helpers for the toolbar
  const cpSeg = (key, cur, opts, lab) => `<div class="cp-seg-c" role="group" aria-label="${esc(lab)}"><span class="cp-lab">${esc(lab)}</span><div class="cp-seg">${opts.map(([v, t, tip]) => `<button data-cpset="${key}:${v}" aria-pressed="${String(cur) === String(v)}"${tip ? ` title="${esc(tip)}"` : ""}>${t}</button>`).join("")}</div></div>`;
  const cpTog = (key, on, t, tip) => `<button class="cp-tog" data-cptog="${key}" aria-pressed="${!!on}" title="${esc(tip)}"><i></i>${t}</button>`;
  function cmpTimeline(rows) {
    const lo = Math.min(...rows.map((r) => +r.a)), hi = Math.max(...rows.map((r) => +r.b)) + 864e5, span = hi - lo || 864e5;
    const lab = (d) => new Date(d).toLocaleDateString("en-IN", DFMT);
    return `<div class="cp-tl" aria-hidden="true"><div class="cp-tl-in" style="height:${8 + rows.length * 7}px">${rows.map((r) => `<span style="left:${((r.a - lo) / span) * 100}%;width:${Math.max(0.8, ((r.b - r.a + 864e5) / span) * 100)}%;top:${r.i * 7}px;background:${r.col}" title="${esc(r.label)}"></span>`).join("")}</div><div class="cp-tl-ax"><span>${lab(lo)}</span><span>${lab(hi - 864e5)}</span></div></div>`;
  }
  function cmpCtlHTML(state) {
    const c = cmpState(state), ref = state.ref, rows = c.per.map((pd, i) => { const [a, b] = cmpRange(pd, ref); return { pd, i, a, b, col: CMP_COL[i % CMP_COL.length], label: cmpLabel(pd, ref) }; });
    const opt = (v, lab, sel) => `<option value="${v}"${sel ? " selected" : ""}>${esc(lab)}</option>`, saved = cmpSaved();
    const pers = rows.map(({ pd, i, a, b, col, label }) => `<div class="cp-p${i === c.base ? " is-base" : ""}" style="--pc:${col}">
      <div class="cp-ph"><span class="cp-n">${i + 1}</span><b title="${esc(label)}">${esc(label)}</b><span class="cp-sp"></span>
        ${i ? `<button class="cp-x" data-cpup="${i}" title="Move left" aria-label="Move period ${i + 1} left">‹</button>` : ""}${i < rows.length - 1 ? `<button class="cp-x" data-cpdn="${i}" title="Move right" aria-label="Move period ${i + 1} right">›</button>` : ""}
        <button class="cp-x" data-cpshift="${i}:1" title="Step this period back by its own length" aria-label="Step period ${i + 1} back">⇤</button><button class="cp-x" data-cpshift="${i}:-1" title="Step this period forward by its own length" aria-label="Step period ${i + 1} forward">⇥</button>
        ${rows.length > 2 ? `<button class="cp-x del" data-cpdel="${i}" title="Remove" aria-label="Remove period ${i + 1}">×</button>` : ""}</div>
      <select data-cpp="${i}" aria-label="Period ${i + 1}">${["wk", "lw", "7", "30", "mtd", "lm", "all"].map((p) => opt(p, PERIODS[p], pd.p === p)).join("")}${opt("custom", "Custom dates", pd.p === "custom")}</select>
      <div class="cp-dt"><input type="date" data-cpfrom="${i}" min="2026-09-17" value="${isoDay(a)}" aria-label="Period ${i + 1} from"><span>→</span><input type="date" data-cpto="${i}" min="2026-09-17" value="${isoDay(b)}" aria-label="Period ${i + 1} to"></div>
      <div class="cp-pf"><span>${cmpDays(a, b)} days</span>${i === c.base ? '<span class="cp-tag">Baseline</span>' : `<button class="lnk" data-cpbase="${i}">Set as baseline</button>`}</div></div>`).join("");
    const add = c.per.length < CMP_MAX ? `<div class="cp-add"><span class="cp-lab">Add a period</span><button data-cpadd="prev" title="Same length, right before the earliest period">Previous period</button><button data-cpadd="ly" title="The first period, one month earlier">Month earlier</button><button data-cpadd="dup" title="Copy the last period, then edit its dates">Custom</button><small>${c.per.length} of ${CMP_MAX}</small></div>` : "";
    const mm = c.menu === "m" ? `<div class="cp-menu" role="dialog" aria-label="Metrics">${Object.entries(CMP_GRP).map(([g, gl]) => { const ks = Object.keys(CMP_M).filter((k) => CMP_M[k][5] === g), allOn = ks.every((k) => c.m.includes(k)); return `<div class="cp-mg"><div class="cp-mg-h"><b>${gl}</b><button class="lnk" data-cpmg="${g}">${allOn ? "None" : "All"}</button></div>${ks.map((k) => `<label class="cp-ck"><input type="checkbox" data-cpm="${k}"${c.m.includes(k) ? " checked" : ""}> ${esc(CMP_M[k][0])}</label>`).join("")}</div>`; }).join("")}<div class="cp-mg-f"><button class="lnk" data-cpmall="1">Everything</button><button class="lnk" data-cpmall="0">Default set</button><button class="cp-btn" data-cpmenu="">Done</button></div></div>` : "";
    const sm = c.menu === "s" ? `<div class="cp-menu cp-sv" role="dialog" aria-label="Saved comparisons"><b>Saved comparisons</b>${saved.length ? saved.map((v, i) => `<div class="cp-svr"><button class="lnk" data-cpload="${i}">${esc(v.name)}</button><small>${v.cfg.per.length} periods</small><button class="cp-x del" data-cpunsave="${i}" aria-label="Delete ${esc(v.name)}">×</button></div>`).join("") : '<p class="muted sm">Nothing saved yet.</p>'}<div class="cp-svf"><input id="cpname" type="text" placeholder="Name this comparison" maxlength="40"><button class="cp-btn" data-cpsave="1">Save current</button></div><small class="muted">Saved in this browser. Preset periods keep following today.</small></div>` : "";
    return `<div class="cp-top">
        <label class="cp-qc"><span class="cp-lab">Quick compare</span><select id="cppre">${opt("", "Choose a comparison…", !c.pre)}${Object.entries(CMP_PRE).map(([k, p]) => opt(k, p[0], c.pre === k)).join("")}</select></label>
        <div class="cp-acts"><div class="cp-pop"><button class="cp-btn" data-cpmenu="s" aria-expanded="${c.menu === "s"}">Saved${saved.length ? ` <b>${saved.length}</b>` : ""} ▾</button>${sm}</div>
        <button class="cp-btn" data-cpswap="1" title="Reverse the period order">⇄ Reverse</button><button class="cp-btn" data-cpcopy="1" title="Copy the table to paste into a sheet">Copy table</button></div></div>
      ${cmpTimeline(rows)}
      <div class="cp-ps">${pers}${add}</div>
      <div class="cp-bar-t">
        ${cpSeg("view", c.view, [["table", "Table"], ["cards", "Cards"], ["chart", "Daily chart"]], "View")}
        ${cpSeg("delta", c.delta, [["pct", "%", "Percent change"], ["abs", "±", "Difference"], ["both", "Both"], ["idx", "Index", "Baseline = 100"], ["off", "Off", "Hide change"]], "Change")}
        ${cpSeg("vs", c.vs, [["base", "Baseline", "Every period against the baseline"], ["prev", "Previous", "Each period against the one to its left"]], "Against")}
        <div class="cp-seg-c"><span class="cp-lab">Options</span><div class="cp-togs">${cpTog("norm", c.norm, "Per day", "Divide counts, revenue and spend by days, so periods of different length compare fairly")}${cpTog("heat", c.heat, "Heatmap", "Shade cells by how much they changed")}${cpTog("hl", c.hl, "Best / worst", "Mark the best and worst period in each row")}${cpTog("bars", c.bars, "Bars", "Show a bar under each number")}</div></div>
        <div class="cp-pop"><span class="cp-lab">Metrics</span><button class="cp-btn" data-cpmenu="m" aria-expanded="${c.menu === "m"}">${c.m.length} shown ▾</button>${mm}</div>
      </div>
      <div class="cp-bar-t cp-bd">
        ${cpSeg("by", c.by, Object.entries(CMP_BY).map(([k, v]) => [k, v]), "Break down by")}
        ${c.by !== "none" ? `<label class="cp-sel"><span class="cp-lab">Metric</span><select id="cpbym">${Object.entries(CMP_M).map(([k, d]) => opt(k, d[0], c.byM === k)).join("")}</select></label>
          ${cpSeg("bsort", c.bsort, [["size", "Largest"], ["change", "Biggest change"], ["name", "A–Z"]], "Sort")}
          <label class="cp-sel"><span class="cp-lab">Rows</span><select id="cptop">${[5, 8, 15, 50].map((n) => opt(n, n === 50 ? "All" : "Top " + n, c.top === n)).join("")}</select></label>
          <div class="cp-seg-c"><span class="cp-lab">&nbsp;</span>${cpTog("share", c.share, "Share of total", "Show each row as a share of its period's total")}</div>` : ""}
      </div>`;
  }
  function cmpChart(c, rows) {
    const m = c.chartM, W = 1000, H = 260, P = [18, 14, 26, 60];
    const ser = rows.map((r) => { const v = new Array(r.days).fill(0); for (const l of r.ls) { const i = Math.round((l.date - r.a) / 864e5); if (i < 0 || i >= r.days) continue; v[i] += m === "leads" ? 1 : m === "trials" ? (l.trial ? 1 : 0) : m === "conv" ? (l.conv ? 1 : 0) : l.conv ? l.rev : 0; } if (c.cum) for (let i = 1; i < v.length; i++) v[i] += v[i - 1]; return v; });
    const n = Math.max(...rows.map((r) => r.days)), mx = Math.max(1, ...ser.flat()), x = (i) => P[3] + (n > 1 ? (i / (n - 1)) * (W - P[1] - P[3]) : 0), y = (v) => P[0] + (1 - v / mx) * (H - P[0] - P[2]);
    const fm = (v) => (m === "rev" ? "₹" + Math.round(v).toLocaleString("en-IN") : Math.round(v).toLocaleString("en-IN"));
    const grid = [0, 0.25, 0.5, 0.75, 1].map((t) => `<line x1="${P[3]}" x2="${W - P[1]}" y1="${y(mx * t)}" y2="${y(mx * t)}"/><text x="${P[3] - 6}" y="${y(mx * t) + 4}" text-anchor="end">${fm(mx * t)}</text>`).join("");
    const lines = ser.map((v, k) => `<g style="--pc:${rows[k].col}"${k === c.base ? ' class="base"' : ""}><polyline points="${v.map((q, i) => `${x(i).toFixed(1)},${y(q).toFixed(1)}`).join(" ")}"/>${v.map((q, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(q).toFixed(1)}" r="${n > 40 ? 1.6 : 2.6}"><title>${esc(rows[k].label)} · day ${i + 1} (${new Date(+rows[k].a + i * 864e5).toLocaleDateString("en-IN", DFMT)}): ${fm(q)}</title></circle>`).join("")}</g>`).join("");
    const ticks = [0, Math.floor((n - 1) / 2), n - 1].filter((t, i, a) => a.indexOf(t) === i).map((t) => `<text x="${x(t)}" y="${H - 4}" text-anchor="middle">Day ${t + 1}</text>`).join("");
    const tot = rows.map((r, k) => `<span style="--pc:${r.col}"><i></i>${esc(r.label)} <b>${fm(c.cum ? ser[k][ser[k].length - 1] || 0 : ser[k].reduce((a, b) => a + b, 0))}</b></span>`).join("");
    return `<div class="cp-ch-t">${cpSeg("chartM", m, Object.entries(CMP_CH), "Plot")}<div class="cp-seg-c"><span class="cp-lab">&nbsp;</span>${cpTog("cum", c.cum, "Running total", "Add each day to the days before it")}</div></div>
      <svg class="cp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(CMP_CH[m])} per day, periods overlaid from their first day"><g class="cp-gr">${grid}</g>${lines}<g class="cp-ax">${ticks}</g></svg>
      <div class="cp-lg">${tot}</div><p class="muted sm">Periods are lined up by their first day so their shape can be compared. Conversions and revenue are placed on each lead's sign-up day.</p>`;
  }
  function cmpCards(c, rows, ms) {
    return `<div class="cp-cards">${ms.map((m) => {
      const d = CMP_M[m], vals = rows.map((r) => cpVal(c, r, m, r.s)), max = Math.max(0, ...vals.filter((v) => v != null && isFinite(v)).map(Math.abs)), bi = c.vs === "base" ? c.base : rows.length - 1;
      const head = vals[bi], ri = c.vs === "base" ? -1 : bi - 1;
      return `<div class="cp-card" title="${esc(METRIC[m] ? METRIC[m][1] : d[0])}"><div class="cp-card-h">${esc(d[0])}${c.norm && d[4] ? " <small>per day</small>" : ""}</div><div class="cp-card-v">${cmpFmt(head, d[1], c.norm && d[4])}${ri >= 0 ? cmpChip(cmpChange(c, m, head, vals[ri])) : ""}</div><small class="muted">${esc(rows[bi].label)}</small>
        <div class="cp-card-l">${rows.map((r, i) => { const v = vals[i], rj = cmpRefIdx(c, i), ch = rj >= 0 && c.delta !== "off" ? cmpChange(c, m, v, vals[rj]) : null; return `<div class="cp-cl"><span class="cp-cl-n" style="--pc:${r.col}"><i></i>${esc(r.label)}</span><span class="cp-cl-b"><i style="width:${max && v != null ? (Math.abs(v) / max) * 100 : 0}%;background:${r.col}"></i></span><b>${cmpFmt(v, d[1], c.norm && d[4])}</b>${cmpChip(ch)}</div>`; }).join("")}</div></div>`;
    }).join("")}</div>`;
  }
  function cmpHTML(state) {
    const c = cmpState(state), rows = cmpModel(state), ms = c.m.filter((k) => CMP_M[k]);
    const bs = rows[c.base], movers = [];
    rows.forEach((r, i) => { const ri = cmpRefIdx(c, i); if (ri < 0) return; const rb = rows[ri]; ["leads", "trials", "conv", "rev", "cac", "crate"].forEach((m) => { const v = cpVal(c, r, m, r.s), bv = cpVal(c, rb, m, rb.s); if (v != null && bv && isFinite(v)) movers.push([m, i, ri, (v - bv) / Math.abs(bv)]); }); });
    movers.sort((p, q) => Math.abs(q[3]) - Math.abs(p[3]));
    const sum = movers.slice(0, 4).map(([m, i, ri, ch]) => { const good = CMP_M[m][2] === 0 ? "" : (ch > 0) === (CMP_M[m][2] > 0) ? "up" : "dn"; return `<div class="cp-mv ${good}"><span>${esc(CMP_M[m][0])}</span><b>${ch > 0 ? "▲" : "▼"} ${Math.abs(Math.round(ch * 100))}%</b><small><i style="background:${rows[i].col}"></i>${esc(rows[i].label)} vs <i style="background:${rows[ri].col}"></i>${esc(rows[ri].label)}</small></div>`; }).join("");
    const warn = rows.some((r) => r.days !== rows[0].days) && !c.norm ? `<div class="cp-w"><span>Periods have different lengths (${[...new Set(rows.map((r) => r.days))].join(", ")} days).</span><button class="lnk" data-cptog="norm">Compare per day</button></div>` : "";
    let main;
    if (c.view === "chart") main = cmpChart(c, rows);
    else if (c.view === "cards") main = cmpCards(c, rows, ms);
    else {
      const head = `<tr><th class="l cp-corner">${c.norm ? "Per day" : "Metric"}<small>${c.vs === "prev" ? "change vs period to the left" : "change vs baseline"}</small></th>${rows.map((r, i) => `<th class="num cp-th${i === c.base && c.vs === "base" ? " base" : ""}" style="--pc:${r.col}"><span class="cp-thn"><i></i>${esc(r.label)}</span><small>${cmpSpan(r.a, r.b)} · ${r.days}d</small><button class="lnk" data-cpuse="${i}" title="Set the page's period filter to these dates">Use for page</button></th>`).join("")}</tr>`;
      const body = Object.keys(CMP_GRP).map((g) => { const gm = ms.filter((m) => CMP_M[m][5] === g); return gm.length ? `<tr class="cp-gh"><th colspan="${rows.length + 1}">${CMP_GRP[g]}</th></tr>` + gm.map((m) => cmpRowHTML(c, rows, m, (r) => r.s, esc(CMP_M[m][0]))).join("") : ""; }).join("");
      let seg = "";
      if (c.by !== "none") {
        const names = {}, keys = new Set(); rows.forEach((r) => r.seg.forEach((s, k) => { keys.add(k); names[k] = names[k] || r.names.get(k); }));
        const val = (k, r) => cpVal(c, r, c.byM, r.seg.get(k)), lastI = rows.length - 1, refI = c.vs === "base" ? c.base : Math.max(0, lastI - 1), cmpI = c.vs === "base" ? (c.base === lastI ? 0 : lastI) : lastI;
        const score = (k) => c.bsort === "change" ? Math.abs((val(k, rows[cmpI]) || 0) - (val(k, rows[refI]) || 0)) : rows.reduce((t, r) => t + Math.abs(val(k, r) || 0), 0);
        const ord = [...keys].sort((a, b) => c.bsort === "name" ? String(names[a]).localeCompare(String(names[b])) : score(b) - score(a)), shown = ord.slice(0, c.top);
        seg = `<tr class="cp-gh"><th colspan="${rows.length + 1}">${esc(CMP_M[c.byM][0])} by ${esc(CMP_BY[c.by].toLowerCase())}${ord.length > shown.length ? ` <small>top ${shown.length} of ${ord.length}</small>` : ""}</th></tr>` + shown.map((k) => cmpRowHTML(c, rows, c.byM, (r) => r.seg.get(k), esc(names[k] || k), "cp-seg-r", true)).join("");
      }
      main = `<div class="cp-wrap"><table class="cp-t"><thead>${head}</thead><tbody>${body}${seg}</tbody></table></div>`;
    }
    return `${sum ? `<div class="cp-mvs">${sum}</div>` : ""}${warn}${main}<p class="muted sm cp-foot">Every period uses the filters above except the date. Conversions count only purchases made by each period's last day, so a recent period can look lower until its leads have had time to buy. Green is better, red worse; for costs, lower is better.</p>`;
  }
  function cmpTSV(state) {
    const c = cmpState(state), rows = cmpModel(state), out = [["Metric"].concat(rows.map((r) => `${r.label} (${isoDay(r.a)} to ${isoDay(r.b)})`))];
    const line = (lab, m, get) => out.push([lab].concat(rows.map((r) => { const v = cpVal(c, r, m, get(r)); return v == null || !isFinite(v) ? "" : CMP_M[m][1] === "pct" ? (v * 100).toFixed(1) + "%" : String(Math.round(v * 100) / 100); })));
    c.m.forEach((m) => line(CMP_M[m][0] + (c.norm && CMP_M[m][4] ? " per day" : ""), m, (r) => r.s));
    if (c.by !== "none") { const ks = new Set(); rows.forEach((r) => r.seg.forEach((_, k) => ks.add(k))); for (const k of ks) { const nm = rows.map((r) => r.names.get(k)).find(Boolean) || k; line(`${CMP_BY[c.by]}: ${nm} · ${CMP_M[c.byM][0]}`, c.byM, (r) => r.seg.get(k)); } }
    return out.map((r) => r.join("\t")).join("\n");
  }
  function cmpMove(c, i, j) { [c.per[i], c.per[j]] = [c.per[j], c.per[i]]; if (c.base === i) c.base = j; else if (c.base === j) c.base = i; }
  // Event handling for the compare card; returns true when it handled the event
  function cmpEvent(e, state, draw, toast) {
    const c = cmpState(state), t = e.target, ref = state.ref, say = (m) => toast && toast(m);
    if (e.type === "click") {
      if (c.menu && !t.closest(".cp-pop")) { c.menu = ""; draw(); return !!t.closest("#s-compare") && !t.closest("button,select,input,label"); }
      const b = t.closest("#s-compare [data-cpset],#s-compare [data-cptog],[data-cpbase],[data-cpdel],[data-cpup],[data-cpdn],[data-cpshift],[data-cpadd],[data-cpmg],[data-cpmall],[data-cpmenu],[data-cpcopy],[data-cpswap],[data-cpuse],[data-cpsave],[data-cpload],[data-cpunsave]"); if (!b) return false;
      const d = b.dataset;
      if (d.cpset) { const [k, v] = d.cpset.split(":"); c[k] = k === "top" ? +v : v; }
      else if (d.cptog) c[d.cptog] = !c[d.cptog];
      else if (d.cpbase) { c.base = +d.cpbase; c.vs = "base"; }
      else if (d.cpdel) { const i = +d.cpdel; c.per.splice(i, 1); if (c.base === i) c.base = 0; else if (c.base > i) c.base--; c.pre = ""; }
      else if (d.cpup) cmpMove(c, +d.cpup, +d.cpup - 1);
      else if (d.cpdn) cmpMove(c, +d.cpdn, +d.cpdn + 1);
      else if (d.cpshift) { const [i, n] = d.cpshift.split(":").map(Number), nx = cmpShift(c.per[i], ref, n); if (nx.from < "2026-09-17") { say("No data before 17 Sep 2026"); return true; } c.per[i] = nx; c.pre = ""; }
      else if (d.cpadd) { if (c.per.length >= CMP_MAX) return true; const earliest = c.per.reduce((x, p) => (cmpRange(p, ref)[0] < cmpRange(x, ref)[0] ? p : x)); if (d.cpadd === "prev") c.per.push(cmpShift(earliest, ref, 1)); else if (d.cpadd === "ly") { const [a, b2] = cmpRange(c.per[0], ref), mb = (x) => { const y = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() - 1, 1)), last = new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth() + 1, 0)).getUTCDate(); return isoDay(new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), Math.min(x.getUTCDate(), last)))); }; c.per.push({ p: "custom", from: mb(a), to: mb(b2) }); } else { const [a, b2] = cmpRange(c.per[c.per.length - 1], ref); c.per.push({ p: "custom", from: isoDay(a), to: isoDay(b2) }); } c.pre = ""; }
      else if (d.cpmg) { const ks = Object.keys(CMP_M).filter((k) => CMP_M[k][5] === d.cpmg), on = ks.every((k) => c.m.includes(k)); c.m = Object.keys(CMP_M).filter((k) => (ks.includes(k) ? !on : c.m.includes(k))); }
      else if (d.cpmall) c.m = d.cpmall === "1" ? Object.keys(CMP_M) : CMP_DEF_M.slice();
      else if (d.cpmenu != null) c.menu = c.menu === d.cpmenu ? "" : d.cpmenu;
      else if (d.cpswap) { c.per.reverse(); c.base = c.per.length - 1 - c.base; }
      else if (d.cpuse) { const [a, b2] = cmpRange(c.per[+d.cpuse], ref); state.f.period = "custom"; state.f.from = isoDay(a); state.f.to = isoDay(b2); say("Page now shows " + cmpLabel(c.per[+d.cpuse], ref)); }
      else if (d.cpsave) { const inp = document.getElementById("cpname"), name = (inp && inp.value.trim()) || c.per.map((p) => cmpLabel(p, ref)).join(" vs "), cfg = {}; CMP_KEEP.forEach((k) => { cfg[k] = JSON.parse(JSON.stringify(c[k])); }); const list = cmpSaved().filter((v) => v.name !== name); list.unshift({ name, cfg }); say(cmpSave(list.slice(0, 20)) ? `Saved “${name}”` : "Couldn't save in this view"); }
      else if (d.cpload) { const v = cmpSaved()[+d.cpload]; if (v) { Object.assign(c, JSON.parse(JSON.stringify(v.cfg)), { menu: "", pre: "" }); say(`Loaded “${v.name}”`); } }
      else if (d.cpunsave) { const list = cmpSaved(); list.splice(+d.cpunsave, 1); cmpSave(list); }
      else if (d.cpcopy) { const txt = cmpTSV(state); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => say("Comparison copied. Paste it into a sheet."), () => say("Couldn't copy in this view")); return true; }
      draw(); return true;
    }
    if (e.type === "change") {
      if (t.matches("[data-cpp]")) { const i = +t.dataset.cpp; c.per[i] = t.value === "custom" ? (() => { const [a, b] = cmpRange(c.per[i], ref); return { p: "custom", from: isoDay(a), to: isoDay(b) }; })() : { p: t.value }; c.pre = ""; }
      else if (t.matches("[data-cpfrom],[data-cpto]")) { const i = +(t.dataset.cpfrom || t.dataset.cpto), [a, b] = cmpRange(c.per[i], ref); c.per[i] = { p: "custom", from: t.dataset.cpfrom != null ? t.value || isoDay(a) : isoDay(a), to: t.dataset.cpto != null ? t.value || isoDay(b) : isoDay(b) }; c.pre = ""; }
      else if (t.matches("[data-cpm]")) { const k = t.dataset.cpm; c.m = Object.keys(CMP_M).filter((x) => (x === k ? t.checked : c.m.includes(x))); }
      else if (t.id === "cppre") { if (!t.value) return true; const p = CMP_PRE[t.value]; c.per = p[1](ref); c.base = p[2]; c.pre = t.value; }
      else if (t.id === "cpbym") c.byM = t.value; else if (t.id === "cptop") c.top = +t.value;
      else return false;
      draw(); return true;
    }
    return false;
  }

  function renderAll(state) {
    P_BASIS = state.f.base || "mom";
    const { all, f, ref, live, snap } = state, leads = filterLeads(all, f, ref);
    VIEW.clear();
    return {
      filters: filterPanel(all, f, ref, state.ui.open, leads.length, state.ui.fopen),
      kpis: kpis(all, leads, f, ref, snap), wkctl: weeklyCtlHTML(state), weekly: weeklyHTML(state), cmpctl: cmpCtlHTML(state), cmp: cmpHTML(state), srcout: srcOutcomeHTML(leads, (k, p) => k === "n" ? DD(p && p !== "A" ? "plat" : "all", p && p !== "A" ? p : "", "leads") : DD("out", k, "leads", p && p !== "A" ? p : undefined)), recon: reconHTML(all, f, ref, snap), funnel: funnel(leads), trend: trend(leads, f, ref), studios: studioBars(leads), insights: insights(leads, f),
      ads: gridHTML("ads", tableModel("ads", state), state), cre: gridHTML("cre", tableModel("cre", state), state),
      camps: gridHTML("camps", tableModel("camps", state), state), buys: purchases(leads, snap, state), google: gridHTML("google", tableModel("google", state), state), stages: gridHTML("stages", tableModel("stages", state), state), feed: gridHTML("feed", tableModel("feed", state), state), quality: quality(all, snap)
    };
  }

  // ---------- drill-down ----------
  // Every number on the page carries data-dd: which slice of leads it counts (d, v) and which metric (m).
  const DD = (d, v, m, p) => ` data-dd="${esc(JSON.stringify(p ? { d, v, m, p } : { d, v, m }))}"`;
  const creKey = (l) => (l.plat === "Google" ? "Google|" + l.camp + " · " + String(l.ad).replace(/ · \d+$/, "") : l.plat + "|" + String(l.ad).replace(/\s+/g, " ").trim().toLowerCase());
  const isoDay = (d) => d.toISOString().slice(0, 10);
  const METRIC = {
    leads: ["Leads", "Unique people who signed up, counted once by phone number (or email), on the day of their first submission."],
    dups: ["Repeat submissions", "Form submissions from people who had already signed up. They are removed from lead counts."],
    trials: ["Trials attended", "Leads whose first checked-in Momence class came on or after their sign-up day. The rate is out of leads whose visits have loaded."],
    trate: ["Lead to trial rate", "Trials attended divided by leads with Momence visit data loaded."],
    conv: ["Converted", "Leads who bought a class pack or membership on or after signing up, leaving out retail, money credits, single classes, intro offers, zero value sales and anything bought for the trial."],
    crate: ["Lead to conversion rate", "Converted leads divided by all leads in this slice."],
    rev: ["Revenue from converts", "Value of qualifying pack and membership sales by these leads after sign-up, net of refunds."],
    spend: ["Spend", "Lifetime spend on the ads behind these leads: Meta from Meta Ads Manager (or the Creative Performance sheet until the first sync), Google from the Google Ads account."],
    cpl: ["Cost per lead", "Spend divided by leads."],
    cpt: ["Cost per trial", "Spend divided by trials attended."],
    cac: ["Cost per conversion", "Spend divided by converted leads."],
    roas: ["Return on spend", "Revenue from converts divided by spend."],
    match: ["Matched to the exact ad", "Ad leads matched by Meta ad id or Google click id, rather than by UTM names."],
    lead: ["Lead detail", "Everything known about this sign-up."]
  };
  function ddSubset(spec, leads) {
    const v = spec.v;
    const fn = { all: () => true, ad: (l) => l.adKey === v, cre: (l) => creKey(l) === v, camp: (l) => l.campKey === v, set: (l) => l.setKey === v, studio: (l) => l.studio === v,
      plat: (l) => l.ch === v, day: (l) => isoDay(l.date) === v && (!spec.p || l.ch === spec.p), item: (l) => l.conv && l.item === v, ms: (l) => msKind(l) === v, stage: (l) => l.stage === v, sgroup: (l) => stageGroup(l.stage) === v, lead: (l) => String(l.id) === String(v), fmt: (l) => formatOf(l) === v, out: (l) => outBucket(l) === v && (!spec.p || l.ch === spec.p),
      wk: (l) => wkPickFull(l, String(v).split("|")) }[spec.d] || (() => true);
    return leads.filter(fn);
  }
  function ddTitle(spec, sub) {
    const l = sub[0] || {};
    switch (spec.d) {
      case "ad": return ["Ad", l.ad || "This ad", (l.camp || "") + (l.set ? " › " + l.set : "")];
      case "cre": return ["Creative", spec.v.split("|").slice(1).join("|"), "Every ad and ad set that ran it"];
      case "camp": return ["Campaign", l.camp || "This campaign", l.plat || ""];
      case "set": { const g = spec.v[0] === "G" && G_AGS[spec.v.slice(1)]; return [l.plat === "Google" || g ? "Ad group" : "Ad set", l.set || (g ? g[0] : "This ad set"), l.camp || (g ? G_CAMPS[g[1]][0] : "")]; }
      case "studio": return ["Studio", (STUDIOS[spec.v] || [spec.v])[0], (STUDIOS[spec.v] || ["", ""])[1]];
      case "plat": return ["Platform", PLAT[spec.v] || spec.v, ""];
      case "day": return ["Day", new Date(spec.v + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }), spec.p ? PLAT[spec.p] + " leads" : "All platforms"];
      case "item": return ["First purchase", spec.v, "Converted leads whose first qualifying purchase this was"];
      case "fmt": return ["Ad format", spec.v, ""];
      case "ms": return ["Momence lead status", MSK[spec.v] || spec.v, "Unique leads in this view"];
      case "out": return ["Lead outcome", (OUTB.find((o) => o[0] === spec.v) || ["", spec.v])[1], (spec.p ? PLAT[spec.p] + " · " : "") + OUTB_DEF[spec.v]];
      case "wk": { const [x, y, k] = String(spec.v).split("|"), dl = (z) => new Date(z + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
        const lab = k[0] === "o" ? (k.slice(-1) === "A" ? "" : PLAT[k.slice(-1)] + " · ") + (OUTB.find((o) => o[0] === k.slice(1, -1)) || ["", ""])[1] : k[0] === "r" ? WK_WHY[k.slice(1)][0] : { M: "Meta leads", G: "Google leads", P: "Platform leads", S: "Sign-ups (backend)", L: "Left out, legitimate", U: "Unexplained gap" }[k];
        const parts = String(spec.v).split("|"); const sub2 = sub[0]; const ctxs = [3, 5].filter((i) => parts[i]).map((i) => WK_DIMS[parts[i]][2](parts[i + 1], sub2)).join(" · ");
        return ["Weekly reconciliation", lab + (ctxs ? " · " + ctxs : ""), (x === y ? dl(x) : dl(x) + " to " + dl(y)) + (k[0] === "r" ? " · " + WK_WHY[k.slice(1)][1] : k[0] === "o" ? " · " + OUTB_DEF[k.slice(1, -1)] : "")]; }
      case "lead": return ["Lead", l.name || "Sign-up on " + (l.date ? l.date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : ""), (STUDIOS[l.studio] || [""])[0]];
      default: return ["Overview", "All leads in this view", "Everything the filters above leave in"];
    }
  }
  function ddSpend(spec, sub, f, ref) {
    const at = ALL_TIME(f), [a, b] = periodRange(f.period, ref, f), one = (k) => { if (at) return adSpend(k); const x = spendIn(k, a, b); return x ? x.spend : null; };
    if (spec.d === "ad") return one(spec.v);
    const keys = new Set(sub.map((l) => l.adKey)); let t = 0, any = false;
    for (const k of keys) { const s = one(k); if (s != null) { t += s; any = true; } }
    return any ? t : null;
  }
  function barsBlock(title, entries, total, cls) {
    if (!entries.length) return "";
    const max = Math.max(1, ...entries.map((e) => e[1]));
    return `<div class="dd-sec"><h4>${title}</h4>${entries.map(([lab, n, extra, dd]) => `<div class="dd-row"${dd || ""}><span class="dd-l">${lab}</span><span class="dd-b"><i class="${cls || "sok"}" style="width:${Math.max(2, (n / max) * 100)}%"></i></span><b>${fmt(n)}</b><span class="muted sm">${extra != null ? extra : pct(n, total)}</span></div>`).join("")}</div>`;
  }
  function weekStart(d) { const dow = (d.getUTCDay() + 4) % 7; return new Date(d - dow * 864e5); }
  function drillHTML(spec, state) {
    P_BASIS = state.f.base || "mom";
    const { all, f, ref } = state, base = spec.d === "lead" ? all : spec.d === "wk" ? wkLeads(all, f, new Date(String(spec.v).split("|")[0] + "T00:00:00Z"), new Date(String(spec.v).split("|")[1] + "T00:00:00Z")) : filterLeads(all, spec.d === "ms" ? Object.assign({}, f, { base: "all" }) : f, ref);
    const sub = ddSubset(spec, base), s = stats(sub), [kind, name, ctx] = ddTitle(spec, sub);
    const m = METRIC[spec.m] || METRIC.leads, spend = ddSpend(spec, sub, f, state.ref);
    const focus = spec.show || (["trials", "trate", "cpt"].includes(spec.m) ? "trials" : ["conv", "crate", "rev", "cac", "roas"].includes(spec.m) ? "conv" : "all");
    const tile = (lab, val, sub2, mk) => `<button class="dd-k${spec.m === mk ? " on" : ""}" data-ddm="${mk}"><span>${lab}</span><b>${val}</b>${sub2 ? `<small>${sub2}</small>` : ""}</button>`;
    let body = "";
    if (spec.d === "lead" && sub[0]) {
      const l = sub[0];
      const row = (a, b) => `<div class="dd-f"><span>${a}</span><b>${b}</b></div>`;
      body = `<div class="dd-grid">${row("Signed up", l.date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }))}${row("Studio", esc(STUDIOS[l.studio][0]))}${row("Platform", esc(l.plat))}${row("Campaign", esc(l.camp))}${row(l.plat === "Google" ? "Ad group" : "Ad set", esc(l.set))}${row("Ad", esc(l.ad))}${row("Matched by", { exact: "Ad id or click id", utm: "UTM names", none: "Not matched" }[matchOf(l)])}${row("Form submissions", l.n)}${row("Momence profile", l.hasMember ? "Yes" : "No")}${row("Momence lead", esc(msReason(l)))}${row("Trial", l.trial ? (l.td === 0 ? "Same day as sign-up" : l.td + " days after sign-up") : l.known ? "No class attended yet" : "Visit data not loaded")}${row("Converted", l.conv ? `${esc(l.item)} · ${inr(l.rev)}` : "Not yet")}${l.conv && l.cd != null ? row("Days to buy", l.cd) : ""}${l.cls ? row("Class interest", esc(l.cls)) : ""}</div>
        <div class="dd-acts"><button data-ddgo='${esc(JSON.stringify({ d: "ad", v: l.adKey, m: "leads" }))}'>Open this lead's ad</button><button data-ddgo='${esc(JSON.stringify({ d: "camp", v: l.campKey, m: "leads" }))}'>Open its campaign</button></div>`;
    } else {
      const tiles = `<div class="dd-ks">${tile("Leads", fmt(s.leads), "", "leads")}${tile("Trials", fmt(s.trials), s.known ? pct(s.trials, s.known) + " of " + fmt(s.known) : "no visit data", "trials")}${tile("Converted", fmt(s.conv), pct(s.conv, s.leads) + " of leads" + (sub.some((l) => l.laterConv) ? ` · ${sub.filter((l) => l.laterConv).length} more bought after the period` : ""), "conv")}${tile("Revenue", s.rev ? inr(s.rev) : "–", s.conv ? inr(s.rev / s.conv) + " per convert" : "", "rev")}${tile("Spend", spend != null ? inr(spend) : "–", spend != null ? (ALL_TIME(f) ? "lifetime" : "estimated for the period") : "not matched", "spend")}${tile("CAC", spend && s.conv ? inr(spend / s.conv) : "–", spend && s.leads ? "CPL " + inr(spend / s.leads) : "", "cac")}</div>`;
      const maths = spend && ["cpl", "cpt", "cac", "roas", "spend"].includes(spec.m) ? `<p class="dd-math">${spec.m === "cpl" ? `${inr(spend)} ÷ ${fmt(s.leads)} leads = <b>${s.leads ? inr(spend / s.leads) : "–"}</b>` : spec.m === "cpt" ? `${inr(spend)} ÷ ${fmt(s.trials)} trials = <b>${s.trials ? inr(spend / s.trials) : "–"}</b>` : spec.m === "cac" ? `${inr(spend)} ÷ ${fmt(s.conv)} conversions = <b>${s.conv ? inr(spend / s.conv) : "–"}</b>` : spec.m === "roas" ? `${inr(s.rev)} revenue ÷ ${inr(spend)} spend = <b>${(s.rev / spend).toFixed(2)}×</b>` : `${inr(spend)} across ${new Set(sub.map((l) => l.adKey)).size} ads`}</p>` : "";
      const cnt = (keyFn, labFn, ddFn) => { const mm = new Map(); for (const l of sub) { const k = keyFn(l); if (k == null || k === "") continue; if (!mm.has(k)) mm.set(k, { n: 0, c: 0, t: 0, l }); const o = mm.get(k); o.n++; if (l.conv) o.c++; if (l.trial) o.t++; } return [...mm.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, o]) => [esc(labFn(o.l, k)), o.n, `${o.t} trials · ${o.c} conv.`, ddFn ? ddFn(k) : ""]); };
      const wk = new Map(); for (const l of sub) { const k = isoDay(weekStart(l.date)); if (!wk.has(k)) wk.set(k, [0, 0]); wk.get(k)[0]++; if (l.conv) wk.get(k)[1]++; }
      const weeks = [...wk.entries()].sort().slice(-12).map(([k, v]) => [new Date(k + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) + " week", v[0], v[1] + " conv.", ""]);
      const cdb = [["Same day", 0, 0], ["1 to 3 days", 1, 3], ["4 to 7 days", 4, 7], ["8 to 14 days", 8, 14], ["15 to 30 days", 15, 30], ["Over 30 days", 31, 1e9]].map(([lab, a, b]) => [lab, sub.filter((l) => l.conv && l.cd != null && l.cd >= a && l.cd <= b).length]).filter((x) => x[1]).map((x) => [x[0], x[1], null, ""]);
      const outc = [["Attended a trial", s.trials, null, ""], ["No trial yet", sub.filter((l) => l.known && !l.trial).length, null, ""], ["Visit data not loaded", sub.filter((l) => !l.known).length, null, ""], ["Bought a pack or membership", s.conv, null, ""]].filter((x) => x[1]);
      body = tiles + maths
        + (spec.d !== "studio" ? barsBlock("By studio", cnt((l) => l.studio, (l, k) => STUDIOS[k][0], (k) => DD("studio", k, spec.m)), s.leads) : "")
        + (spec.d !== "plat" && spec.d !== "ad" && spec.d !== "set" ? barsBlock("By platform", cnt((l) => l.ch, (l, k) => PLAT[k], (k) => DD("plat", k, spec.m)), s.leads, "sM") : "")
        + barsBlock("Outcome", outc, s.leads)
        + barsBlock("Where they stand now", OUTB.map(([k, h]) => [h, sub.filter((l) => outBucket(l) === k).length, null, ""]).filter((x) => x[1]), s.leads)
        + (spec.d === "wk" ? barsBlock("Momence match", Object.keys(MSK).map((k) => [MSK[k], sub.filter((l) => msKind(l) === k).length, null, ""]).filter((x) => x[1]), s.leads) : "")
        + (!["ad", "day"].includes(spec.d) ? barsBlock("Top ads", cnt((l) => (l.plat === "Other" ? "" : l.adKey), (l) => l.ad, (k) => DD("ad", k, spec.m)).slice(0, 8), s.leads, "sM") : "")
        + (spec.d === "camp" ? barsBlock("Ad sets", cnt((l) => l.setKey, (l) => l.set, (k) => DD("set", k, spec.m)).slice(0, 8), s.leads, "sM") : "")
        + (spec.d !== "day" ? barsBlock("By week (Wed to Tue)", weeks, s.leads) : "")
        + (s.conv ? barsBlock("What converts bought first", cnt((l) => (l.conv ? l.item : ""), (l, k) => k, (k) => DD("item", k, "conv")).slice(0, 8), s.conv) : "")
        + (cdb.length ? barsBlock("Days from sign-up to purchase", cdb, s.conv) : "");
      const listSrc = focus === "trials" ? sub.filter((l) => l.trial) : focus === "conv" ? sub.filter((l) => l.conv) : sub;
      const list = listSrc.slice().reverse().slice(0, 150);
      body += `<div class="dd-sec"><h4>Leads <span class="dd-tabs">${[["all", "All"], ["trials", "Trials"], ["conv", "Converted"]].map(([k, lab]) => `<button data-ddshow="${k}" aria-pressed="${focus === k}">${lab}</button>`).join("")}</span><button class="lnk" data-ddexport="xlsx">Excel</button><button class="lnk" data-ddexport="csv">CSV</button></h4>
        <table class="flat dd-t"><thead><tr><th>Date</th>${state.live ? "<th>Lead</th>" : ""}<th>Studio</th><th>Ad</th><th>Outcome</th></tr></thead><tbody>${list.map((l) => `<tr${DD("lead", l.id, "lead")}><td class="nowrap">${l.dy} ${l.date.toLocaleString("en", { month: "short", timeZone: "UTC" })}</td>${state.live ? `<td>${esc(l.name || "")}</td>` : ""}<td>${esc(STUDIOS[l.studio][0])}</td><td class="clip">${esc(l.ad)}</td><td class="nowrap">${l.conv ? `<span class="tag ok">${inr(l.rev)}</span>` : l.trial ? '<span class="tag mid">trial</span>' : l.known ? '<span class="muted sm">no visit</span>' : '<span class="muted sm">–</span>'}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">None in this slice.</td></tr>`}</tbody></table>${listSrc.length > 150 ? `<p class="muted sm">Showing the newest 150 of ${fmt(listSrc.length)}. Export for all.</p>` : ""}</div>`;
      const apply = { wk: "Show these days in the whole page", out: spec.p ? "Show only this platform" : null, camp: "Show only this campaign", set: "Show only this ad set", studio: "Show only this studio", plat: "Show only this platform", item: "Show only these buyers", day: "Show only this day", ad: "Search the page for this ad", cre: "Search the page for this creative", fmt: "Show only this format", ms: "Show only these leads", stage: "Show only this stage", sgroup: "Show only this stage group" }[spec.d];
      if (apply) body += `<div class="dd-acts"><button data-ddapply="1">${apply}</button></div>`;
    }
    return `<div class="dd-card" role="dialog" aria-modal="true" aria-label="${esc(kind)} detail"><div class="dd-head"><div><div class="dd-kind">${esc(kind)} · ${esc(m[0])}</div><h3>${esc(name)}</h3>${ctx ? `<div class="muted sm">${esc(ctx)}</div>` : ""}</div><button class="lb-x dd-x" data-ddclose="1" aria-label="Close">×</button></div>
      <p class="dd-def">${esc(m[1])}</p>${body}</div>`;
  }
  function ddApply(spec, state) {
    const f = state.f, sub = ddSubset(spec, filterLeads(state.all, spec.d === "ms" ? Object.assign({}, f, { base: "all" }) : f, state.ref)), l = sub[0] || {};
    if (spec.d === "camp") f.camps = [spec.v]; else if (spec.d === "set") f.sets = [spec.v]; else if (spec.d === "studio") f.studios = [spec.v]; else if (spec.d === "plat") f.plats = [spec.v];
    else if (spec.d === "item") { f.items = [spec.v]; } else if (spec.d === "day") { f.period = "custom"; f.from = spec.v; f.to = spec.v; } else if (spec.d === "fmt") f.formats = [spec.v]; else if (spec.d === "ms") f.momence = [spec.v]; else if (spec.d === "stage") f.stages = [spec.v]; else if (spec.d === "sgroup") f.sgroups = [spec.v];
    else if (spec.d === "wk") { const [x, y] = String(spec.v).split("|"); f.period = "custom"; f.from = x; f.to = y; } else if (spec.d === "out" && spec.p) f.plats = [spec.p];
    else if (spec.d === "ad" && l.ad) f.q = l.ad; else if (spec.d === "cre") f.q = spec.v.split("|").slice(1).join("|").split(" · ").pop();
  }

  // ---------- exports ----------
  // Each table is described once as columns and rows, then written as Excel, CSV or PDF.
  const COLT = { text: 0, int: 1, inr: 2, pct: 3, ratio: 4, days: 5 };
  function perfCols(first, extra) { return [{ h: first, t: "text", w: 34, group: false }].concat(extra || []).concat([{ h: "Leads", t: "int" }, { h: "Leads with visit data", t: "int", hide: true }, { h: "Trials", t: "int" }, { h: "Trial rate", t: "pct" }, { h: "Converted", t: "int" }, { h: "Lead to conversion", t: "pct" }, { h: "Revenue", t: "inr" }, { h: "Spend", t: "inr" }, { h: "Cost per lead", t: "inr" }, { h: "Cost per trial", t: "inr", hide: true }, { h: "Cost per conversion", t: "inr" }, { h: "ROAS", t: "ratio" }]); }
  function perfVals(s, spend) { const sp = spend == null ? null : spend; return [s.leads, s.known, s.trials, s.known ? s.trials / s.known : null, s.conv, s.leads ? s.conv / s.leads : null, s.rev || 0, sp, sp && s.leads ? sp / s.leads : null, sp && s.trials ? sp / s.trials : null, sp && s.conv ? sp / s.conv : null, sp ? s.rev / sp : null]; }
  function keysOfAd(r) {
    const l = r.ls && r.ls[0]; if (l) return { camp: l.campKey, set: l.setKey, ch: l.ch };
    const id = r.key.slice(1);
    if (r.key[0] === "M" && mAd[id]) { const set = mSet[mAd[id].set] || {}; return { camp: "M" + set.camp, set: "M" + mAd[id].set, ch: "M" }; }
    if (r.key[0] === "G" && gAd[id]) return { camp: "G" + gAd[id].camp, set: "G" + gAd[id].ag, ch: "G" };
    return { camp: null, set: null, ch: r.plat[0] };
  }
  function tableModel(id, state) {
    const { all, f, ref, snap } = state, leads = filterLeads(all, f, ref), at = ALL_TIME(f), [pa, pb] = periodRange(f.period, ref, f);
    const MATCHL = { exact: "Exact", utm: "UTM names", none: "Not matched" };
    const spendOf = (key) => { if (at) return adSpend(key); const s = spendIn(key, pa, pb); return s ? s.spend : null; };
    const mtxt = (r) => MATCHL[r.match === "exact" ? "exact" : r.match === "utm" || r.match === "id" ? "utm" : "none"];
    const nameCell = (r, small) => `<div class="cn">${thumb(r.key, small)}<div class="cn-t"><div class="adn"><span class="dot d${r.plat[0]}"></span>${esc(r.name)} ${badge(r.match)}</div><div class="muted sub2 clip2">${esc(r.ctype || r.plat)} · ${esc(r.camp)} › ${esc(r.set)}</div></div></div>`;
    const gmeta = (k) => ({ "Campaign": k.camp ? { d: "camp", v: k.camp } : null, "Ad set or ad group": k.set ? { d: "set", v: k.set } : null, "Platform": { d: "plat", v: k.ch }, "Format": null });
    if (id === "ads" || id === "camps") {
      const qq = id === "ads" ? (state.q || "").toLowerCase() : "", rows = adRows(leads, f).filter((r) => (r.s.leads >= state.minLeads || state.minLeads === 0 || id === "camps") && (!qq || (r.name + " " + r.camp + " " + r.set).toLowerCase().includes(qq)));
      rows.forEach((r) => { r.spend = spendOf(r.key); r.allTime = true; r.cpl = r.spend && r.s.leads ? r.spend / r.s.leads : null; r.cac = r.spend && r.s.conv ? r.spend / r.s.conv : null; r.roas = r.spend ? r.s.rev / r.spend : null; VIEW.set(r.key, r); });
      const camps = id === "camps";
      return { title: camps ? "Campaigns, ad sets and ads" : "Ad performance", firstLabel: "Ad",
        cols: perfCols("Ad", [{ h: "Platform", t: "text", hide: !camps }, { h: "Format", t: "text", hide: true }, { h: "Campaign", t: "text", w: 30, hide: !camps }, { h: "Ad set or ad group", t: "text", w: 26, hide: !camps }, { h: "Match", t: "text", hide: true }]),
        rows: rows.map((r) => [r.name, r.plat, r.ctype || "", r.camp, r.set, mtxt(r)].concat(perfVals(r.s, r.spend))),
        meta: rows.map((r) => ({ dd: { d: "ad", v: r.key }, html: nameCell(r, camps), g: gmeta(keysOfAd(r)) })), sum: true };
    }
    if (id === "cre") {
      const qq = (state.q || "").toLowerCase(), rows = creativeRows(leads, f).filter((r) => (r.s.leads >= state.minLeads || state.minLeads === 0) && (!qq || r.name.toLowerCase().includes(qq)));
      rows.forEach((r) => { r.spend = null; (r.keys || []).forEach((k) => { const s = spendOf(k); if (s != null) r.spend = (r.spend || 0) + s; }); r.cpl = r.spend && r.s.leads ? r.spend / r.s.leads : null; r.cac = r.spend && r.s.conv ? r.spend / r.s.conv : null; r.roas = r.spend ? r.s.rev / r.spend : null; r.key = (r.keys || []).find((k) => mediaOf(k)) || (r.keys || [])[0]; r.allTime = true; if (r.key && !VIEW.has(r.key)) VIEW.set(r.key, r); });
      const cell = (r) => `<div class="cn">${thumb(r.key)}<div class="cn-t"><div class="adn"><span class="dot d${r.plat[0]}"></span>${esc(r.name)}</div><div class="muted sub2">${esc(r.ctype || r.plat)} · ${r.ads} ad${r.ads > 1 ? "s" : ""} in ${r.sets.size} ad set${r.sets.size > 1 ? "s" : ""}</div></div></div>`;
      return { title: "Creative performance", cols: perfCols("Creative", [{ h: "Platform", t: "text", hide: true }, { h: "Format", t: "text", hide: true }, { h: "Ads", t: "int", hide: true }, { h: "Ad sets", t: "int", hide: true }]),
        rows: rows.map((r) => [r.name, r.plat, r.ctype || "", r.ads, r.sets.size].concat(perfVals(r.s, r.spend))),
        meta: rows.map((r) => ({ dd: { d: "cre", v: r.ckey }, html: cell(r), g: { Platform: { d: "plat", v: r.plat[0] } } })), sum: true };
    }
    if (id === "google") {
      const gIn = f.studios.length || f.cities.length ? new Set(adRows(leads, f).map((r) => r.key)) : null, gKeep = gIn ? new Set(G_ADS.filter((x) => gIn.has("G" + x[0])).map((x) => x[1])) : null;
      const byAg = {}; for (const l of leads) if (l.plat === "Google" && l.setKey && G_AGS[l.setKey.slice(1)]) (byAg[l.setKey.slice(1)] = byAg[l.setKey.slice(1)] || []).push(l);
      const list = Object.entries(G_AGS).filter(([, [, cid]]) => !f.active || isLiveGCamp(cid)).map(([agid, [nm, cid]]) => { const ads = G_ADS.filter((a) => a[1] === agid && (!gIn || gIn.has("G" + a[0]))), sh = at ? 1 : gCampShare(cid, pa, pb) || 0, cost = ads.reduce((x, a) => x + a[4], 0) * sh, clicks = ads.reduce((x, a) => x + a[5], 0) * sh, conv = ads.reduce((x, a) => x + a[7], 0) * sh, s = stats(byAg[agid] || []); return { agid, cid, v: [nm, G_CAMPS[cid][0], G_CAMPS[cid][1], cost, clicks, s.leads, s.known, s.trials, s.known ? s.trials / s.known : null, s.conv, s.leads ? s.conv / s.leads : null, s.rev, s.leads ? cost / s.leads : null, s.conv ? cost / s.conv : null, cost ? s.rev / cost : null, conv] }; }).filter((r) => r.v[3] > 0.5 || r.v[5] > 0).filter((r) => !gKeep || gKeep.has(r.agid));
      const gRest = leads.filter((l) => l.plat === "Google" && !(l.setKey && G_AGS[l.setKey.slice(1)])); if (gRest.length) { const s = stats(gRest); list.push({ agid: "", cid: "", v: ["Ad group not identified", "Google click without a known ad group", "", 0, 0, s.leads, s.known, s.trials, s.known ? s.trials / s.known : null, s.conv, s.leads ? s.conv / s.leads : null, s.rev, null, null, null, 0] }); }
      return { title: "Google Ads: real leads vs Google's count", firstLabel: "Ad group",
        cols: [{ h: "Ad group", t: "text", w: 24 }, { h: "Campaign", t: "text", w: 30 }, { h: "Status", t: "text" }, { h: "Spend", t: "inr" }, { h: "Clicks", t: "int" }, { h: "Real leads", t: "int" }, { h: "Leads with visit data", t: "int", hide: true }, { h: "Trials", t: "int" }, { h: "Trial rate", t: "pct", hide: true }, { h: "Converted", t: "int" }, { h: "Lead to conversion", t: "pct" }, { h: "Revenue", t: "inr" }, { h: "Cost per lead", t: "inr" }, { h: "Cost per conversion", t: "inr" }, { h: "ROAS", t: "ratio" }, { h: "Google's conversions", t: "dec" }],
        rows: list.map((r) => r.v), meta: list.map((r) => r.agid ? { dd: { d: "set", v: "G" + r.agid }, g: { Campaign: { d: "camp", v: "G" + r.cid } } } : { dd: { d: "plat", v: "G" } }), sum: true };
    }
    if (id === "studios") {
      const rows = [...group(leads, "studio").entries()].map(([k, ls]) => { const s = stats(ls), c = { M: 0, G: 0, O: 0 }; ls.forEach((l) => c[l.ch]++); return [STUDIOS[k][0], STUDIOS[k][1], c.M, c.G, c.O, s.leads, s.known, s.trials, s.known ? s.trials / s.known : null, s.conv, s.leads ? s.conv / s.leads : null, s.rev]; });
      const keys = [...group(leads, "studio").keys()];
      return { title: "Studios", cols: [{ h: "Studio", t: "text", w: 22 }, { h: "City", t: "text" }, { h: "Meta leads", t: "int" }, { h: "Google leads", t: "int" }, { h: "Other leads", t: "int" }, { h: "Leads", t: "int" }, { h: "Leads with visit data", t: "int", hide: true }, { h: "Trials", t: "int" }, { h: "Trial rate", t: "pct" }, { h: "Converted", t: "int" }, { h: "Lead to conversion", t: "pct" }, { h: "Revenue", t: "inr" }], rows, meta: keys.map((k) => ({ dd: { d: "studio", v: k } })), sum: true };
    }
    if (id === "stages") {
      const m = new Map(); for (const l of leads) { const k = l.stage; if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
      const ord = (g) => STG_GROUPS.indexOf(g), keys = [...m.keys()].sort((a, b) => ord(stageGroup(a)) - ord(stageGroup(b)) || m.get(b).length - m.get(a).length);
      const rows = keys.map((k) => { const ls = m.get(k), s = stats(ls), c = { M: 0, G: 0, O: 0 }; ls.forEach((l) => c[l.ch]++); return [k, stageGroup(k), c.M, c.G, c.O, s.leads, leads.length ? s.leads / leads.length : null, s.known, s.trials, s.known ? s.trials / s.known : null, s.conv, s.leads ? s.conv / s.leads : null, s.rev]; });
      return { title: "Momence stages", firstLabel: "Stage", cols: [{ h: "Stage", t: "text", w: 40 }, { h: "Stage group", t: "text", w: 22 }, { h: "Meta leads", t: "int" }, { h: "Google leads", t: "int" }, { h: "Other leads", t: "int" }, { h: "Leads", t: "int" }, { h: "Share of leads", t: "pct", nosum: true }, { h: "Leads with visit data", t: "int", hide: true }, { h: "Trials", t: "int" }, { h: "Trial rate", t: "pct" }, { h: "Converted", t: "int" }, { h: "Lead to conversion", t: "pct" }, { h: "Revenue", t: "inr" }], rows, meta: keys.map((k) => ({ dd: { d: "stage", v: k }, g: { "Stage group": { d: "sgroup", v: stageGroup(k) } } })), sum: true };
    }
    if (id === "funnel") {
      const ks = ["M", "G", "O"].filter((k) => leads.some((l) => l.ch === k));
      const rows = ks.map((k) => { const s = stats(leads.filter((l) => l.ch === k)); return [PLAT[k], s.leads, s.known, s.trials, s.known ? s.trials / s.known : null, s.conv, s.leads ? s.conv / s.leads : null, s.rev, s.conv ? s.rev / s.conv : null]; });
      return { title: "Lead to member by platform", cols: [{ h: "Platform", t: "text" }, { h: "Leads", t: "int" }, { h: "Leads with visit data", t: "int" }, { h: "Trials", t: "int" }, { h: "Trial rate", t: "pct" }, { h: "Converted", t: "int" }, { h: "Lead to conversion", t: "pct" }, { h: "Revenue", t: "inr" }, { h: "Revenue per convert", t: "inr" }], rows, meta: ks.map((k) => ({ dd: { d: "plat", v: k } })), sum: true };
    }
    if (id === "buys") {
      const items = {}; for (const l of leads) if (l.conv) { const k = l.item || "Unknown"; items[k] = items[k] || [0, 0]; items[k][0]++; items[k][1] += l.rev; }
      const list = Object.entries(items);
      return { title: "What converted leads bought first", firstLabel: "First purchase", cols: [{ h: "First purchase", t: "text", w: 34 }, { h: "Count", t: "int" }, { h: "Value", t: "inr" }], rows: list.map(([k, v]) => [k, v[0], v[1]]), meta: list.map(([k]) => ({ dd: { d: "item", v: k, m: "conv" } })), sum: true };
    }
    if (id === "feed" || id === "leads") {
      const src = state.ddList || leads, live = state.live;
      return { title: id === "leads" ? "Leads in this slice" : "Leads", firstLabel: "Date",
        cols: [{ h: "Signed up", t: "text", w: 12, group: false }].concat(live ? [{ h: "Lead", t: "text", w: 18, group: false }, { h: "Class interest", t: "text", w: 16 }] : []).concat([{ h: "Studio", t: "text", w: 16 }, { h: "City", t: "text", hide: true }, { h: "Platform", t: "text" }, { h: "Campaign", t: "text", w: 30 }, { h: "Ad set or ad group", t: "text", w: 26, hide: true }, { h: "Ad", t: "text", w: 30 }, { h: "Match", t: "text", hide: true }, { h: "Form submissions", t: "int", hide: true }, { h: "Momence profile", t: "text", hide: true }, { h: "Momence lead", t: "text" }, { h: "Why not in Momence", t: "text", w: 40, hide: true, group: false }, { h: "Momence stage", t: "text", w: 30 }, { h: "Stage group", t: "text", w: 20 }, { h: "Trial", t: "text" }, { h: "Days to trial", t: "days", hide: true }, { h: "Bought", t: "text", hide: true }, { h: "First purchase", t: "text", w: 26 }, { h: "Revenue", t: "inr" }, { h: "Days to buy", t: "days", hide: true }]),
        rows: src.map((l) => [isoDay(l.date)].concat(live ? [l.name || "", l.cls || ""] : []).concat([STUDIOS[l.studio][0], cityOf(l), l.plat, l.camp, l.set, l.ad, MATCHL[matchOf(l)], l.n, l.hasMember ? "Yes" : "No", MSK[msKind(l)], msKind(l) === "w" ? "" : msReason(l), l.stage, stageGroup(l.stage), l.trial ? "Attended" : l.known ? "Not yet" : "Not loaded", l.trial ? l.td : null, l.conv ? "Yes" : "No", l.conv ? l.item : "", l.conv ? l.rev : null, l.conv ? l.cd : null])),
        meta: src.map((l) => ({ dd: { d: "lead", v: l.id, m: "lead" }, g: { Studio: { d: "studio", v: l.studio }, Platform: { d: "plat", v: l.ch }, Campaign: { d: "camp", v: l.campKey }, "Momence lead": { d: "ms", v: msKind(l) }, "Momence stage": { d: "stage", v: l.stage }, "Stage group": { d: "sgroup", v: stageGroup(l.stage) } } })), sum: true };
    }
    return null;
  }
  function filterSummary(state) {
    const f = state.f, [a, b] = periodRange(f.period, state.ref, f), parts = [`${a.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} to ${b.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`];
    if (f.active) parts.push("Active ads only");
    if (f.studios.length) parts.push("Studios: " + f.studios.map((s) => STUDIOS[s][0]).join(", "));
    if (f.plats.length) parts.push("Platforms: " + f.plats.map((p) => PLAT[p]).join(", "));
    if (f.cities.length) parts.push("City: " + f.cities.join(", "));
    if (f.camps.length) parts.push(f.camps.length + " campaign" + (f.camps.length > 1 ? "s" : ""));
    if (f.sets.length) parts.push(f.sets.length + " ad set" + (f.sets.length > 1 ? "s" : ""));
    if (f.formats.length) parts.push("Format: " + f.formats.join(", "));
    if (f.match.length) parts.push("Match: " + f.match.join(", "));
    if (f.outcome.length) parts.push("Outcome: " + f.outcome.map((o) => OUTCOMES[o]).join(", "));
    if (f.items.length) parts.push("Bought: " + f.items.join(", "));
    if (f.sgroups && f.sgroups.length) parts.push("Stage group: " + f.sgroups.join(", "));
    if (f.stages && f.stages.length) parts.push("Stage: " + f.stages.join(", "));
    if (f.member !== "all") parts.push(f.member === "yes" ? "Has Momence profile" : "No Momence profile");
    if (f.repeat !== "all") parts.push(f.repeat === "yes" ? "Repeat submitters" : "Single submission");
    if (f.cdMax !== "") parts.push("Converted within " + f.cdMax + " days"); if (f.revMin !== "") parts.push("Revenue at least " + f.revMin); if (f.q) parts.push('Search "' + f.q + '"');
    return parts.join(" · ");
  }
  const fmtCell = (v, t, pdf) => { if (v == null || v === "" || (typeof v === "number" && !isFinite(v))) return t === "text" ? (v || "") : "–"; if (t === "inr") return (pdf ? "Rs " : "₹") + Math.round(v).toLocaleString("en-IN"); if (t === "pct") return Math.round(v * 100) + "%"; if (t === "pct2") return (v * 100).toFixed(2) + "%"; if (t === "ratio") return (+v).toFixed(2) + (pdf ? "x" : "×"); if (t === "dec") return (+v).toLocaleString("en-IN", { maximumFractionDigits: 1 }); if (t === "int" || t === "days") return Math.round(v).toLocaleString("en-IN"); return String(v); };
  function totalsRow(model) {
    if (model.tot !== undefined) return model.tot;
    if (!model.sum) return null;
    const rowsR = model.kinds ? model.rows.filter((r, i) => model.kinds[i] === "r") : model.rows;
    const idx = (h) => model.cols.findIndex((c) => c.h === h), row = model.cols.map(() => null); row[0] = "Total";
    model.cols.forEach((c, i) => { if (c.t === "int" || c.t === "inr" || c.t === "dec") { if (!/^Cost per|per convert|Revenue per|^Days to/.test(c.h)) row[i] = rowsR.reduce((a, r) => a + (typeof r[i] === "number" ? r[i] : 0), 0); } });
    const g = (h) => row[idx(h)], set = (h, v) => { const i = idx(h); if (i >= 0) row[i] = v; };
    if (idx("Trial rate") >= 0) set("Trial rate", g("Leads with visit data") ? g("Trials") / g("Leads with visit data") : null);
    if (idx("Lead to conversion") >= 0) set("Lead to conversion", (g("Leads") || g("Real leads")) ? g("Converted") / (g("Leads") || g("Real leads")) : null);
    const sp = g("Spend"); if (sp) { set("Cost per lead", g("Leads") || g("Real leads") ? sp / (g("Leads") || g("Real leads")) : null); set("Cost per trial", g("Trials") ? sp / g("Trials") : null); set("Cost per conversion", g("Converted") ? sp / g("Converted") : null); set("ROAS", g("Revenue") != null ? g("Revenue") / sp : null); }
    set("Revenue per convert", g("Converted") ? g("Revenue") / g("Converted") : null);
    if (idx("Share of leads") >= 0) set("Share of leads", g("Leads") ? 1 : null);
    model.cols.forEach((c, i) => { if (c.t === "text" && i > 0) row[i] = ""; });
    return row;
  }
  function csvOf(model, state) {
    const q = (v) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [model.cols.map((c) => q(c.h)).join(",")];
    const raw = (v, t) => (v == null ? "" : t === "pct" || t === "pct2" ? (v * 100).toFixed(1) : t === "inr" ? Math.round(v) : t === "ratio" || t === "dec" ? (+v).toFixed(2) : v);
    for (const r of model.rows) lines.push(r.map((v, i) => q(raw(v, model.cols[i].t))).join(","));
    const tot = totalsRow(model); if (tot) lines.push(tot.map((v, i) => q(raw(v, model.cols[i].t))).join(","));
    return "﻿" + lines.join("\r\n") + "\r\n";
  }
  function tsvOf(model) { return [model.cols.map((c) => c.h).join("\t")].concat(model.rows.map((r) => r.map((v, i) => fmtCell(v, model.cols[i].t)).join("\t"))).join("\n"); }
  const libs = {};
  function loadLib(src, test) { if (test()) return Promise.resolve(); if (root.__loadExportLibs) return root.__loadExportLibs().then(() => { if (!test()) throw new Error("Could not load " + src); }); if (!libs[src]) libs[src] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = () => res(); s.onerror = () => { delete libs[src]; rej(new Error("Could not load " + src)); }; document.head.appendChild(s); }); return libs[src]; }
  async function xlsxOf(model, state) {
    await loadLib("lib/xlsx-style.min.js", () => !!root.XLSX);
    const X = root.XLSX, n = model.cols.length, ink = "1F2430", line = { style: "thin", color: { rgb: "D9DCE3" } };
    const aoa = [["Physique 57 · " + model.title], [filterSummary(state)], ["Generated " + new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) + " · " + (state.live ? "live from Supabase" : "snapshot") + " · Leads: Supabase sign-ups · Outcomes: Momence · Spend: Meta and Google Ads"], [], model.cols.map((c) => c.h)];
    model.rows.forEach((r) => aoa.push(r.map((v) => (v == null || (typeof v === "number" && !isFinite(v)) ? "" : v))));
    const tot = totalsRow(model); if (tot) aoa.push(tot.map((v) => (v == null ? "" : v)));
    const ws = X.utils.aoa_to_sheet(aoa), hr = 4, numFmt = { int: "#,##0", days: "0", inr: '"₹"#,##,##0', pct: "0%", pct2: "0.00%", ratio: '0.00"×"', dec: "#,##0.0" };
    ws["!merges"] = [0, 1, 2].map((r) => ({ s: { r, c: 0 }, e: { r, c: Math.max(0, n - 1) } }));
    const put = (r, c, s) => { const a = X.utils.encode_cell({ r, c }); if (!ws[a]) ws[a] = { t: "s", v: "" }; ws[a].s = s; };
    put(0, 0, { font: { bold: true, sz: 16, color: { rgb: ink } } }); put(1, 0, { font: { sz: 10, color: { rgb: "555B66" } } }); put(2, 0, { font: { sz: 9, italic: true, color: { rgb: "8A909B" } } });
    for (let c = 0; c < n; c++) put(hr, c, { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { patternType: "solid", fgColor: { rgb: ink } }, alignment: { horizontal: model.cols[c].t === "text" ? "left" : "right", vertical: "center", wrapText: true }, border: { bottom: line } });
    const last = aoa.length - 1;
    for (let r = hr + 1; r <= last; r++) {
      const isTot = tot && r === last, kind = model.kinds ? model.kinds[r - hr - 1] : "r", depth = model.groupedBy ? model.groupedBy.length : 0;
      for (let c = 0; c < n; c++) {
        const t = model.cols[c].t, st = { alignment: { horizontal: t === "text" ? "left" : "right", vertical: "center" }, border: { bottom: line }, font: { color: { rgb: ink }, bold: !!isTot || kind !== "r" } };
        if (isTot) st.fill = { patternType: "solid", fgColor: { rgb: "E4E7EE" } }; else if (kind === "g0") st.fill = { patternType: "solid", fgColor: { rgb: "E9ECF5" } }; else if (kind === "g1") st.fill = { patternType: "solid", fgColor: { rgb: "F3F4F8" } }; else if ((r - hr) % 2 === 0) st.fill = { patternType: "solid", fgColor: { rgb: "FAFBFC" } };
        if (c === 0) { if (kind === "g1") st.alignment.indent = 1; else if (kind === "r" && depth) st.alignment.indent = depth; }
        if (numFmt[t]) st.numFmt = numFmt[t];
        put(r, c, st);
      }
    }
    ws["!cols"] = model.cols.map((c, i) => { let w = Math.min(14, (c.h || "").length + 2); for (const r of model.rows.slice(0, 400)) { const v = r[i]; const l = v == null ? 0 : (c.t === "text" ? String(v).length : fmtCell(v, c.t, true).length) + 2; if (l > w) w = l; } return { wch: Math.max(c.t === "text" ? 12 : 9, Math.min(c.t === "text" ? 48 : 16, w)) }; });
    ws["!rows"] = [{ hpt: 24 }, {}, {}, {}, { hpt: 30 }];
    ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: hr, c: 0 }, e: { r: last - (tot ? 1 : 0), c: n - 1 } }) };
    ws["!views"] = [{ state: "frozen", ySplit: hr + 1, xSplit: 1 }];
    const notes = X.utils.aoa_to_sheet([["About this export"], [], ["Table", model.title], ["Filters", filterSummary(state)], ["Rows", model.rows.length], ["Leads", "Unique people by phone number (or email); the first submission decides the ad."], ["Trials", "First checked-in Momence class on or after the sign-up day."], ["Conversions", "A lead converts with their first qualified Momence sale on or after the sign-up day and no later than the end of the period: payment succeeded, value above zero, and not retail, money credits, 2 for 1, intro or complimentary offers."], ["Spend", "Meta spend per ad from the Creative Performance sheet, Google spend from the Google Ads account. For a period shorter than the full span, Meta spend is spread evenly over the days each ad ran and Google spend follows each campaign's daily cost."]]);
    notes["!cols"] = [{ wch: 14 }, { wch: 110 }]; notes.A1.s = { font: { bold: true, sz: 14 } };
    for (let r = 2; r <= 8; r++) { const a = "A" + (r + 1); if (notes[a]) notes[a].s = { font: { bold: true } }; const b = "B" + (r + 1); if (notes[b]) notes[b].s = { alignment: { wrapText: true, vertical: "top" } }; }
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, model.title.replace(/[\\/?*:[\]]/g, "").slice(0, 31)); X.utils.book_append_sheet(wb, notes, "About");
    wb.Props = { Title: model.title, Author: "Physique 57", Company: "Physique 57 India" };
    const out = new Uint8Array(X.write(wb, { type: "array", bookType: "xlsx", cellStyles: true }));
    // SheetJS does not write frozen panes, so add them to the first sheet's XML directly.
    try {
      const cfb = X.CFB.read(out, { type: "array" }), ent = X.CFB.find(cfb, "/xl/worksheets/sheet1.xml");
      const xml = new TextDecoder().decode(ent.content), cell = X.utils.encode_cell({ r: hr + 1, c: 1 });
      const pane = `<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="${hr + 1}" topLeftCell="${cell}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${cell}" sqref="${cell}"/></sheetView></sheetViews>`;
      if (xml.includes('<sheetViews><sheetView workbookViewId="0"/></sheetViews>')) { ent.content = new TextEncoder().encode(xml.replace('<sheetViews><sheetView workbookViewId="0"/></sheetViews>', pane)); ent.size = ent.content.length; return new Uint8Array(X.CFB.write(cfb, { fileType: "zip", type: "array" })); }
    } catch (e) { /* keep the file without frozen panes */ }
    return out;
  }
  async function pdfOf(model, state) {
    await loadLib("lib/jspdf.umd.min.js", () => !!(root.jspdf && root.jspdf.jsPDF));
    await loadLib("lib/jspdf.plugin.autotable.min.js", () => !!(root.jspdf && root.jspdf.jsPDF && root.jspdf.jsPDF.API.autoTable));
    const { jsPDF } = root.jspdf, wide = model.cols.length > 9, doc = new jsPDF({ orientation: "landscape", unit: "pt", format: wide ? "a3" : "a4", compress: true });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    doc.setFillColor(31, 36, 48); doc.rect(0, 0, W, 64, "F");
    doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.text("Physique 57 · " + model.title, 36, 34);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(filterSummary(state).replace(/₹/g, "Rs "), 36, 50, { maxWidth: W - 72 });
    const tot = totalsRow(model), body = model.rows.map((r) => r.map((v, i) => fmtCell(v, model.cols[i].t, true)));
    doc.autoTable({ startY: 82, head: [model.cols.map((c) => c.h)], body, foot: tot ? [tot.map((v, i) => fmtCell(v, model.cols[i].t, true))] : undefined, theme: "grid", showFoot: "lastPage", showHead: "everyPage", margin: { left: 36, right: 36, bottom: 40 },
      styles: { font: "helvetica", fontSize: wide ? 7.5 : 8.5, cellPadding: 4, lineColor: [217, 220, 227], lineWidth: 0.4, textColor: [31, 36, 48], overflow: "linebreak" },
      headStyles: { fillColor: [31, 36, 48], textColor: 255, fontStyle: "bold", valign: "middle" }, footStyles: { fillColor: [238, 240, 244], textColor: [31, 36, 48], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [250, 251, 252] },
      columnStyles: Object.fromEntries(model.cols.map((c, i) => [i, { halign: c.t === "text" ? "left" : "right", cellWidth: c.t === "text" ? "auto" : "wrap" }])),
      didParseCell: (d) => { if (d.section === "foot" || d.section === "head") d.cell.styles.halign = model.cols[d.column.index].t === "text" ? "left" : "right"; if (model.kinds && d.section === "body") { const k = model.kinds[d.row.index]; if (k === "g0") { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = [233, 236, 245]; } else if (k === "g1") { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = [243, 244, 248]; } else if (d.column.index === 0 && model.groupedBy && model.groupedBy.length) d.cell.styles.cellPadding = { top: 4, bottom: 4, right: 4, left: 4 + 10 * model.groupedBy.length }; } },
      didDrawPage: () => { doc.setFontSize(8); doc.setTextColor(138, 144, 155); doc.text("Generated " + new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) + " · " + (state.live ? "live data" : "snapshot") + " · Leads: Supabase · Outcomes: Momence · Spend: Meta and Google Ads", 36, H - 18); } });
    const np = doc.internal.getNumberOfPages(); for (let i = 1; i <= np; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(138, 144, 155); doc.text("Page " + i + " of " + np, W - 36, H - 18, { align: "right" }); }
    return new Uint8Array(doc.output("arraybuffer"));
  }
  async function copyText(txt) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); return; } } catch (e) { /* fall back below */ }
    const ta = document.createElement("textarea"); ta.value = txt; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } ta.remove();
    if (!ok) throw new Error("this browser blocked copying");
  }
  async function runExport(id, format, state, toast) {
    const base0 = tableModel(id, state); if (!base0) return;
    const model = id === "leads" ? base0 : flatModel(base0, gridUI(state, id));
    if (!model.rows.length) { toast("There are no rows to export in this view."); return; }
    const stamp = new Date(), d = stamp.toISOString().slice(0, 10), base = ("physique57-" + model.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + d);
    try {
      if (format === "copy") { await copyText(tsvOf(model)); toast(`Copied ${model.rows.length} rows. Paste into a sheet or a message.`); return; }
      const dl = root.claude && root.claude.use ? await root.claude.use("downloads") : null;
      if (!dl) { toast("Saving files isn't available in this view. Use Copy instead."); return; }
      toast("Preparing the file…");
      const data = format === "csv" ? csvOf(model, state) : format === "xlsx" ? await xlsxOf(model, state) : await pdfOf(model, state);
      await dl.save({ filename: base + "." + format, data });
      toast(`Saved ${model.title} as ${format.toUpperCase()}.`);
    } catch (e) {
      const code = e && e.code;
      toast(code === "declined" ? "Save cancelled." : code === "rate_limited" ? "A save is already waiting for you to confirm." : code === "host_unavailable" ? "This app can't save files. Open the page in a browser to save it." : "The export didn't finish: " + ((e && e.message) || "unknown error"));
    }
  }


  // ---------- grid: sortable, groupable tables with subtotals and a totals row ----------
  // Every table is described once by tableModel(); the same model draws the screen table and every export.
  const MKEY = { Leads: "leads", "Real leads": "leads", Trials: "trials", "Trial rate": "trate", Converted: "conv", "Lead to conversion": "crate", Revenue: "rev", Spend: "spend", "Cost per lead": "cpl", "Cost per trial": "cpt", "Cost per conversion": "cac", ROAS: "roas" };
  const SHORT = { "Lead to conversion": "Lead → conv.", "Cost per lead": "CPL", "Cost per trial": "Cost / trial", "Cost per conversion": "CAC", "Leads with visit data": "With visits", "Ad set or ad group": "Ad set / group", "Google's conversions": "Google's count", "Form submissions": "Forms", "Momence profile": "Momence", "Days to trial": "Days to trial", "Days to buy": "Days to buy", "First purchase": "First purchase" };
  const GDEF = { camps: { g: ["Campaign", "Ad set or ad group"], closed: true }, google: { g: ["Campaign"] }, stages: { g: ["Stage group"] } };
  const SDEF = { weekly: [null, 1], ads: ["Leads", -1], cre: ["Leads", -1], camps: ["Leads", -1], google: ["Spend", -1], feed: ["Signed up", -1], studios: ["Leads", -1], stages: ["Leads", -1], funnel: ["Leads", -1], buys: ["Count", -1] };
  function gridUI(state, id) {
    state.grid = state.grid || {};
    if (!state.grid[id]) { const d = GDEF[id] || {}; state.grid[id] = { sort: (SDEF[id] || [null, -1]).slice(), g: (d.g || []).slice(), closedAll: !!d.closed, flip: {}, all: false }; }
    return state.grid[id];
  }
  const cmpVal = (a, b) => { const na = a == null || a === "" || (typeof a === "number" && !isFinite(a)), nb = b == null || b === "" || (typeof b === "number" && !isFinite(b)); if (na || nb) return na === nb ? 0 : na ? 1 : -1; if (typeof a === "number" && typeof b === "number") return a - b; return String(a).localeCompare(String(b), "en", { numeric: true, sensitivity: "base" }); };
  function sumRows(model, rows, label) {
    const tmp = { cols: model.cols, rows, sum: true };
    const t = totalsRow(tmp); t[0] = label; return t;
  }
  // Arrange rows into nested groups (by header names in ui.g) and sort rows and groups by ui.sort
  function arrange(model, ui) {
    const ci = (h) => model.cols.findIndex((c) => c.h === h);
    const sIdx = ui.sort && ui.sort[0] ? ci(ui.sort[0]) : -1, dir = ui.sort ? ui.sort[1] : -1;
    const idx = model.rows.map((r, i) => i);
    const byRow = (a, b) => (sIdx >= 0 ? cmpVal(model.rows[a][sIdx], model.rows[b][sIdx]) * (cmpNull(model.rows[a][sIdx], model.rows[b][sIdx]) ? 1 : dir) : 0) || a - b;
    const gcols = ui.g.map(ci).filter((i) => i >= 0);
    function build(list, lvl, path) {
      if (lvl >= gcols.length) return list.slice().sort(byRow);
      const gi = gcols[lvl], m = new Map();
      for (const i of list) { const k = String(model.rows[i][gi] == null || model.rows[i][gi] === "" ? "(none)" : model.rows[i][gi]); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }
      const groups = [...m.entries()].map(([k, l]) => { const p = path + "\u0001" + k; return { k, path: p, lvl, rows: l, tot: sumRows(model, l.map((i) => model.rows[i]), k), kids: build(l, lvl + 1, p), meta: model.meta && model.meta[l[0]] && model.meta[l[0]].g ? model.meta[l[0]].g[model.cols[gi].h] : null }; });
      groups.sort((a, b) => (sIdx >= 0 && model.cols[sIdx].t !== "text" ? cmpVal(a.tot[sIdx], b.tot[sIdx]) * (cmpNull(a.tot[sIdx], b.tot[sIdx]) ? 1 : dir) : cmpVal(a.k, b.k) * (sIdx === gi ? dir : 1)) || b.rows.length - a.rows.length);
      return groups;
    }
    return { gcols, tree: build(idx, 0, "") };
  }
  const cmpNull = (a, b) => { const na = a == null || a === "" || (typeof a === "number" && !isFinite(a)), nb = b == null || b === "" || (typeof b === "number" && !isFinite(b)); return na || nb; };
  // Flatten for exports: group rows (kind g0, g1…) followed by their rows (kind r)
  function flatModel(model, ui) {
    const { tree, gcols } = arrange(model, ui), rows = [], kinds = [];
    const walk = (nodes) => { for (const n of nodes) { if (typeof n === "number") { rows.push(model.rows[n]); kinds.push("r"); } else { const t = n.tot.slice(); t[0] = (n.lvl ? "  ".repeat(n.lvl) : "") + n.k + " (" + n.rows.length + ")"; gcols.forEach((g) => { if (g !== 0) t[g] = ""; }); rows.push(t); kinds.push("g" + n.lvl); walk(n.kids); } } };
    walk(tree);
    return Object.assign({}, model, { rows, kinds, tot: model.sum !== false ? totalsRow(model) : null, groupedBy: ui.g.slice() });
  }
  function cellHTML(model, c, ci, v, meta) {
    if (ci === 0 && meta && meta.html) return meta.html;
    if (c.t === "text") return esc(v == null ? "" : v);
    return fmtCell(v, c.t);
  }
  function gridHTML(id, model, state) {
    const ui = gridUI(state, id), { tree, gcols } = arrange(model, ui);
    const vis = model.cols.map((c, i) => i).filter((i) => !model.cols[i].hide && (i === 0 || !gcols.includes(i)));
    const textCols = model.cols.map((c, i) => [c, i]).filter(([c, i]) => c.t === "text" && i > 0 && c.group !== false);
    const opt = (v, lab, sel) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(lab)}</option>`;
    const gsel = (lvl) => `<select data-gby="${id}" data-lvl="${lvl}" aria-label="Group by${lvl ? ", then by" : ""}">${opt("", lvl ? (ui.g[lvl] ? "Remove level" : "+ Add level") : "No grouping", !ui.g[lvl])}${textCols.filter(([c]) => !ui.g.slice(0, lvl).includes(c.h)).map(([c]) => opt(c.h, c.h, ui.g[lvl] === c.h)).join("")}</select>`;
    const lv = []; for (let i = 0; i <= ui.g.length && i < textCols.length; i++) lv.push(i);
    const tools = `<div class="gtools">${id === "weekly" ? "" : `<span class="gb-lab">Group by</span>`}${id === "weekly" ? [] : lv.map((i) => `${i ? '<span class="gb-arr">›</span>' : ""}${gsel(i)}`).join("")}${ui.g.length ? `<button class="gbtn" data-gfold="${id}">${ui.closedAll ? "Expand all" : "Collapse all"}</button>` : ""}
      <label>Sort by <select data-gsort="${id}" aria-label="Sort by">${model.cols.map((c) => opt(c.h, c.h, ui.sort && ui.sort[0] === c.h)).join("")}</select></label><button class="gbtn" data-gdir="${id}" aria-label="Reverse the order">${ui.sort && ui.sort[1] > 0 ? "↑ Low to high" : "↓ High to low"}</button><span class="muted sm">${fmt(model.rows.length)} rows</span></div>`;
    const head = `<thead><tr>${vis.map((i) => { const c = model.cols[i], on = ui.sort && ui.sort[0] === c.h; return `<th class="${c.t === "text" ? "" : "num "}sortable" data-gs="${id}" data-h="${esc(c.h)}" aria-sort="${on ? (ui.sort[1] > 0 ? "ascending" : "descending") : "none"}" title="${esc(c.h)}">${esc(i === 0 && model.firstLabel ? model.firstLabel : SHORT[c.h] || c.h)}${on ? (ui.sort[1] > 0 ? " ↑" : " ↓") : ""}</th>`; }).join("")}</tr></thead>`;
    const row = (ri) => { const r = model.rows[ri], m = (model.meta && model.meta[ri]) || {}; return `<tr${m.dd ? DD(m.dd.d, m.dd.v, m.dd.m || "leads", m.dd.p) : ""}>${vis.map((i) => { const c = model.cols[i], mk = MKEY[c.h]; return `<td class="${c.t === "text" ? (i === 0 ? "first" : "clip") : "num"}"${mk && m.dd ? ` data-m="${mk}"` : ""}>${cellHTML(model, c, i, r[i], m)}</td>`; }).join("")}</tr>`; };
    const cap = ui.all ? 5000 : 150; let shown = 0, body = "";
    const isOpen = (n) => (ui.flip[n.path] ? ui.closedAll : !ui.closedAll);
    const walk = (nodes, visible) => {
      for (const n of nodes) {
        if (typeof n === "number") { if (visible && shown < cap) { body += row(n); shown++; } continue; }
        if (!visible) continue;
        const open = isOpen(n), dd = n.meta;
        body += `<tr style="--lv:${n.lvl}" class="grp l${n.lvl}${open ? " open" : ""}" data-gt="${id}" data-gk="${esc(n.path)}" tabindex="0"${dd ? DD(dd.d, dd.v, dd.m || "leads", dd.p) : ""}>${vis.map((i, j) => { const c = model.cols[i], mk = MKEY[c.h]; if (j === 0) return `<td class="first"><span class="chev">${open ? "▾" : "▸"}</span><b>${esc(n.k)}</b> <span class="muted sm">${n.rows.length}</span></td>`; return `<td class="${c.t === "text" ? "clip" : "num"}"${mk && dd ? ` data-m="${mk}"` : ""}>${c.t === "text" ? "" : `<b>${fmtCell(n.tot[i], c.t)}</b>`}</td>`; }).join("")}</tr>`;
        walk(n.kids, open);
      }
    };
    walk(tree, true);
    const tot = model.sum !== false ? totalsRow(model) : null;
    const foot = tot ? `<tfoot><tr class="tot">${vis.map((i, j) => { const c = model.cols[i]; return `<td class="${c.t === "text" ? "" : "num"}">${j === 0 ? `Total <span class="muted sm">${fmt(model.rows.length)}</span>` : c.t === "text" ? "" : fmtCell(tot[i], c.t)}</td>`; }).join("")}</tr></tfoot>` : "";
    const more = !ui.all && shown >= cap ? `<p class="muted sm">Showing ${cap} of ${fmt(model.rows.length)} rows. <button class="lnk" data-gall="${id}">Show all</button></p>` : "";
    return tools + `<div class="scroll"><table class="flat grid${gcols.length ? " grouped" : ""}" style="--gd:${gcols.length}">${head}<tbody>${body || `<tr><td colspan="${vis.length}" class="muted">Nothing in this view.</td></tr>`}</tbody>${foot}</table></div>` + more;
  }
  function gridEvent(e, state, redraw) {
    const t = e.target;
    const th = t.closest("th[data-gs]"); if (th) { const ui = gridUI(state, th.dataset.gs), h = th.dataset.h; ui.sort = [h, ui.sort && ui.sort[0] === h ? -ui.sort[1] : -1]; redraw(th.dataset.gs); return true; }
    const dir = t.closest("[data-gdir]"); if (dir) { const ui = gridUI(state, dir.dataset.gdir); ui.sort = [ui.sort ? ui.sort[0] : null, ui.sort ? -ui.sort[1] : -1]; redraw(dir.dataset.gdir); return true; }
    const fold = t.closest("[data-gfold]"); if (fold) { const ui = gridUI(state, fold.dataset.gfold); ui.closedAll = !ui.closedAll; ui.flip = {}; redraw(fold.dataset.gfold); return true; }
    const all = t.closest("[data-gall]"); if (all) { gridUI(state, all.dataset.gall).all = true; redraw(all.dataset.gall); return true; }
    const g = t.closest("tr.grp[data-gt]"); if (g && !t.closest("td[data-m]")) { const ui = gridUI(state, g.dataset.gt), k = g.dataset.gk; ui.flip[k] = !ui.flip[k]; redraw(g.dataset.gt); return true; }
    return false;
  }
  function gridChange(e, state, redraw) {
    const t = e.target;
    if (t.matches("[data-gby]")) { const ui = gridUI(state, t.dataset.gby), lvl = +t.dataset.lvl; if (t.value) { const g = ui.g.slice(); g[lvl] = t.value; ui.g = g.filter((h, i) => i <= lvl || h !== t.value); } else ui.g = ui.g.slice(0, lvl); ui.flip = {}; redraw(t.dataset.gby); return true; }
    if (t.matches("[data-gsort]")) { const ui = gridUI(state, t.dataset.gsort), m = tableModel(t.dataset.gsort, state), c = m && m.cols.find((x) => x.h === t.value); ui.sort = [t.value, c && c.t === "text" ? 1 : -1]; redraw(t.dataset.gsort); return true; }
    return false;
  }

  // ---------- spend inside a date window ----------
  // Meta spend is known per ad for its whole life, so a window gets the share of days the ad ran inside it.
  // Google spend is known per campaign per day, so each ad gets its campaign's share for the window.
  const dayOf = (s) => new Date(s + "T00:00:00Z");
  function gCampShare(cid, a, b) {
    const days = G_DAILY[cid]; if (!days) return null; let tot = 0, win = 0;
    for (const [md, v] of Object.entries(days)) { const d = new Date(Date.UTC(2026, +md.slice(0, 2) - 1, +md.slice(2))); tot += v; if (d >= a && d <= b) win += v; }
    return tot ? win / tot : 0;
  }
  function spendIn(adKey, a, b) {
    if (!adKey) return null;
    if (adKey[0] === "M" && /^M\d{18}$/.test(adKey)) {
      const s = M_SPEND[adKey.slice(1)]; if (!s) return null;
      const f = dayOf(s[6]), l = dayOf(s[7]), lo = Math.max(+f, +a), hi = Math.min(+l, +b), run = Math.round((l - f) / 864e5) + 1;
      const share = hi < lo ? 0 : (Math.round((hi - lo) / 864e5) + 1) / run;
      return { spend: s[0] * share, impr: s[1] * share, clicks: s[3] * share };
    }
    if (adKey[0] === "G" && gAd[adKey.slice(1)]) {
      const ad = gAd[adKey.slice(1)], sh = gCampShare(ad.camp, a, b); if (sh == null) return null;
      const row = G_ADS.find((x) => x[0] === adKey.slice(1));
      return { spend: ad.cost * sh, impr: row ? (row[6] || 0) * sh : null, clicks: row ? row[5] * sh : null };
    }
    return null;
  }

  // ---------- report generator ----------
  // Builds one report for a chosen period and location: summary, platform, studio, campaign, ad set, ad and creative
  // performance, written out as a PDF, an Excel workbook or a standalone web page.
  const RLOC = { all: ["All studios", []], mum: ["Mumbai", ["B", "K"]], blr: ["Bengaluru", ["C", "P", "H"]], B: ["Bandra", ["B"]], K: ["Kemps Corner", ["K"]], C: ["Copper & Cloves", ["C"]], P: ["Plash Pilates", ["P"]], H: ["Kenkere House", ["H"]] };
  const RPER = ["lw", "wk", "lm", "mtd", "7", "30", "all", "custom"];
  function reportFormHTML(state, o) {
    const iso = (d) => d.toISOString().slice(0, 10), [a, b] = periodRange(o.period, state.ref, { period: o.period, from: o.from, to: o.to });
    const pv = buildReport(state, o, true);
    const ck = (k, lab) => `<label class="rck"><input type="checkbox" data-rsec="${k}"${o.sec[k] ? " checked" : ""}> ${lab}</label>`;
    return `<div class="rp-card" role="dialog" aria-modal="true" aria-label="Generate a report">
      <div class="rp-head"><div><div class="dd-kind">Report</div><h3>Generate a performance report</h3></div><button class="lb-x dd-x" data-rpclose="1" aria-label="Close">×</button></div>
      <div class="rp-grid">
        <div class="rp-f"><b>Reporting period</b><div class="chips">${RPER.map((p) => `<button class="chip" data-rper="${p}" aria-pressed="${o.period === p}">${PERIODS[p]}</button>`).join("")}</div>
          <div class="row rp-dates"><label class="dt">From <input type="date" id="rfrom" min="2026-09-17" value="${o.period === "custom" ? o.from : iso(a)}"></label><label class="dt">To <input type="date" id="rto" min="2026-09-17" value="${o.period === "custom" ? o.to : iso(b)}"></label></div></div>
        <div class="rp-f"><b>Studio or location <span class="muted sm">optional</span></b><div class="chips">${Object.entries(RLOC).map(([k, [lab]]) => `<button class="chip" data-rloc="${k}" aria-pressed="${o.loc === k}">${lab}</button>`).join("")}</div></div>
        <div class="rp-f"><b>Platforms</b><div class="chips">${["M", "G", "O"].map((p) => `<button class="chip" data-rplat="${p}" aria-pressed="${o.plats.includes(p)}"><span class="dot d${p}"></span>${PLAT[p]}</button>`).join("")}</div></div>
        <div class="rp-f"><b>Sections</b><div class="rcks">${ck("sum", "Summary and highlights")}${ck("plat", "Platforms")}${ck("studio", "Studios")}${ck("stage", "Momence stages")}${ck("camp", "Campaigns")}${ck("set", "Ad sets and ad groups")}${ck("ad", "Ads")}${ck("cre", "Creatives")}${ck("recon", "Leads against Momence")}${ck("leads", "Lead list")}</div></div>
      </div>
      <div class="rp-prev"><div><span>Leads</span><b>${fmt(pv.k.leads)}</b></div><div><span>Trials</span><b>${fmt(pv.k.trials)}</b></div><div><span>Converted</span><b>${fmt(pv.k.conv)}</b></div><div><span>Revenue</span><b>${inr(pv.k.rev)}</b></div><div><span>Spend</span><b>${inr(pv.k.spend)}</b></div><div><span>Ads</span><b>${fmt(pv.nAds)}</b></div></div>
      <p class="muted sm">${esc(pv.periodLabel)} · ${esc(pv.locLabel)}. Spend for a part of an ad's life is spread over the days it ran.</p>
      <div class="rp-acts"><button class="rp-b primary needs-dl" data-rgo="pdf">Download PDF</button><button class="rp-b needs-dl" data-rgo="xlsx">Download Excel</button><button class="rp-b needs-dl" data-rgo="html">Download web page</button></div>
    </div>`;
  }
  function reportState(state, o) {
    const f = Object.assign(EMPTY_F(), { period: o.period, from: o.from || "", to: o.to || "", studios: RLOC[o.loc][1].slice(), plats: o.plats.length === 3 ? [] : o.plats.slice() });
    return Object.assign({}, state, { f, q: "", minLeads: 0, ddList: null });
  }
  function buildReport(state, o, previewOnly) {
    const rs = reportState(state, o), f = rs.f, [a, b] = periodRange(f.period, rs.ref, f), leads = filterLeads(rs.all, f, rs.ref);
    const dstr = (d) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const periodLabel = `${PERIODS[o.period] || "Custom dates"}: ${dstr(a)} to ${dstr(b)}`, locLabel = RLOC[o.loc][0] + (o.plats.length < 3 ? " · " + o.plats.map((p) => PLAT[p]).join(", ") : "");
    const adsM = tableModel("ads", rs), ci = (h) => adsM.cols.findIndex((c) => c.h === h);
    const live = adsM.rows.map((r, i) => i).filter((i) => (adsM.rows[i][ci("Leads")] || 0) > 0 || (adsM.rows[i][ci("Spend")] || 0) >= 1);
    const st = stats(leads), spend = periodSpend(leads, f, rs.ref);
    const k = { leads: st.leads, known: st.known, trials: st.trials, conv: st.conv, rev: st.rev, spend, md: median(st.cd), later: leads.filter((l) => l.laterConv).length };
    if (previewOnly) return { k, periodLabel, locLabel, nAds: live.length };
    // Previous period of the same length, for comparison
    const days = Math.round((b - a) / 864e5) + 1;
    let pa = new Date(a - days * 864e5), pb = new Date(a - 864e5);
    if (o.period === "lm" || o.period === "mtd") { pa = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() - 1, 1)); pb = o.period === "lm" ? new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 0)) : new Date(Math.min(+new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 0)), +pa + (days - 1) * 864e5)); }
    const prevF = Object.assign({}, f, { period: "custom", from: pa.toISOString().slice(0, 10), to: pb.toISOString().slice(0, 10) });
    const pl = pa >= new Date(Date.UTC(2026, 8, 17)) ? filterLeads(rs.all, prevF, rs.ref) : null, ps = pl ? stats(pl) : null;
    let pspend = null; if (pl) { pspend = 0; const pm = tableModel("ads", Object.assign({}, rs, { f: prevF })); const pci = pm.cols.findIndex((c) => c.h === "Spend"); pm.rows.forEach((r) => { pspend += r[pci] || 0; }); }
    // Per-ad extras: impressions and clicks for the window
    const extra = (key) => { const x = ALL_TIME(f) ? (key[0] === "M" && M_SPEND[key.slice(1)] ? { impr: M_SPEND[key.slice(1)][1], clicks: M_SPEND[key.slice(1)][3] } : key[0] === "G" && G_ADS.find((g) => g[0] === key.slice(1)) ? (() => { const g = G_ADS.find((x2) => x2[0] === key.slice(1)); return { impr: g[6], clicks: g[5] }; })() : null) : spendIn(key, a, b); return x || { impr: null, clicks: null }; };
    const RC = [{ h: "Spend", t: "inr" }, { h: "Impressions", t: "int" }, { h: "Clicks", t: "int" }, { h: "CTR", t: "pct2" }, { h: "Leads", t: "int" }, { h: "Cost per lead", t: "inr" }, { h: "Leads with visit data", t: "int", hide: true }, { h: "Trials", t: "int" }, { h: "Trial rate", t: "pct" }, { h: "Converted", t: "int" }, { h: "Lead to conversion", t: "pct" }, { h: "Revenue", t: "inr" }, { h: "Cost per conversion", t: "inr" }, { h: "ROAS", t: "ratio" }];
    const vals = (spend2, impr, clicks, s) => [spend2, impr, clicks, impr && clicks != null ? clicks / impr : null, s.leads, spend2 && s.leads ? spend2 / s.leads : null, s.known, s.trials, s.known ? s.trials / s.known : null, s.conv, s.leads ? s.conv / s.leads : null, s.rev, spend2 && s.conv ? spend2 / s.conv : null, spend2 ? s.rev / spend2 : null];
    // Ad-level rows with their leads, so roll-ups recompute rates from sums
    const adRowsR = adRows(leads, f).filter((r) => r.s.leads > 0 || (spendIn(r.key, a, b) || {}).spend >= 1 || ALL_TIME(f) && adSpend(r.key) > 0);
    const base = adRowsR.map((r) => { const sp = ALL_TIME(f) ? adSpend(r.key) : (spendIn(r.key, a, b) || {}).spend, x = extra(r.key), kk = keysOfAd(r); return { r, sp: sp || 0, impr: x.impr, clicks: x.clicks, s: r.s, kk }; });
    const roll = (keyFn, labFn) => { const m = new Map(); for (const x of base) { const kx = keyFn(x); if (!m.has(kx)) m.set(kx, { lab: labFn(x), xs: [] }); m.get(kx).xs.push(x); } return [...m.values()].map((g) => { const ls = g.xs.flatMap((x) => x.r.ls), s = stats(ls), sp = g.xs.reduce((t, x) => t + x.sp, 0), im = g.xs.some((x) => x.impr != null) ? g.xs.reduce((t, x) => t + (x.impr || 0), 0) : null, cl = g.xs.some((x) => x.clicks != null) ? g.xs.reduce((t, x) => t + (x.clicks || 0), 0) : null; return { lab: g.lab, v: vals(sp, im, cl, s), s, sp, ls, im, cl }; }).sort((p, q) => q.s.leads - p.s.leads || q.sp - p.sp); };
    // Long tables keep their top rows and fold the rest into one "Other" row, so totals still add up
    const CAP = { Campaigns: 12, "Ad sets and ad groups": 12, Ads: 15, Creatives: 12 };
    const capList = (title, list, noun) => { const n = CAP[title]; if (!n || list.length <= n + 1) return list; const head = list.slice(0, n), tail = list.slice(n), ls = tail.flatMap((g) => g.ls), sp = tail.reduce((t, g) => t + g.sp, 0), im = tail.some((g) => g.im != null) ? tail.reduce((t, g) => t + (g.im || 0), 0) : null, cl = tail.some((g) => g.cl != null) ? tail.reduce((t, g) => t + (g.cl || 0), 0) : null, s = stats(ls); return head.concat([{ lab: [`Other ${tail.length} ${noun}`].concat(head[0].lab.slice(1).map(() => "")), v: vals(sp, im, cl, s), s, sp, ls, other: true }]); };
    const NOUN = { Campaigns: "campaigns", "Ad sets and ad groups": "ad sets and groups", Ads: "ads", Creatives: "creatives" };
    const mk = (title, first, extraCols, list, rowFn) => { const l2 = capList(title, list, NOUN[title] || "rows"); return { title, cols: [{ h: first, t: "text", w: 34 }].concat(extraCols).concat(RC), rows: l2.map((g) => (g.other ? g.lab.concat(g.v) : rowFn(g))), sum: true, capped: l2.length < list.length ? CAP[title] : 0, of: list.length }; };
    const tables = [];
    if (o.sec.plat) { const l = roll((x) => x.r.plat, (x) => [x.r.plat === "Other" ? "Other (no ad)" : x.r.plat]); tables.push(mk("Platforms", "Platform", [], l, (g) => [g.lab[0]].concat(g.v))); }
    if (o.sec.stage !== false && o.sec.stage !== undefined) { const sm = tableModel("stages", rs); if (sm && sm.rows.length) { const keep = [0, 1, 5, 6, 7, 8, 9, 10, 11, 12]; tables.push({ title: "Momence stages", note: "Where each counted lead stands in Momence today, from the stage on its Momence lead, grouped into Converted, Trial completed, Trial scheduled, Disqualified, Unresponsive/unreachable, Open and Lost.", cols: keep.map((i) => sm.cols[i]).map((c) => Object.assign({}, c, { hide: c.h === "Leads with visit data" })), rows: sm.rows.map((r) => keep.map((i) => r[i])), sum: true }); } }
    if (o.sec.studio) { const g2 = [...group(leads, "studio").entries()].map(([s2, ls]) => [STUDIOS[s2][0], STUDIOS[s2][1]].concat(vals(null, null, null, stats(ls)))).sort((p, q) => q[6] - p[6]); tables.push({ title: "Studios", cols: [{ h: "Studio", t: "text", w: 24 }, { h: "City", t: "text" }].concat(RC), rows: g2, sum: true, note: "Spend is shown by campaign, not by studio." }); }
    if (o.sec.camp) tables.push(mk("Campaigns", "Campaign", [{ h: "Platform", t: "text" }], roll((x) => x.kk.camp || x.r.camp, (x) => [x.r.camp, x.r.plat]), (g) => g.lab.concat(g.v)));
    if (o.sec.set) tables.push(mk("Ad sets and ad groups", "Ad set or ad group", [{ h: "Campaign", t: "text", w: 30 }, { h: "Platform", t: "text" }], roll((x) => x.kk.set || x.r.set, (x) => [x.r.set, x.r.camp, x.r.plat]), (g) => g.lab.concat(g.v)));
    if (o.sec.ad) tables.push(mk("Ads", "Ad", [{ h: "Ad set or ad group", t: "text", w: 26 }, { h: "Campaign", t: "text", w: 30 }, { h: "Platform", t: "text" }, { h: "Format", t: "text" }], roll((x) => x.r.key, (x) => [x.r.name, x.r.set, x.r.camp, x.r.plat, x.r.ctype || ""]), (g) => g.lab.concat(g.v)));
    if (o.sec.cre) tables.push(mk("Creatives", "Creative", [{ h: "Platform", t: "text" }, { h: "Format", t: "text" }], roll((x) => x.r.plat + "|" + (x.r.plat === "Google" ? x.r.camp + " · " + x.r.name.replace(/ · \d+$/, "") : x.r.name.replace(/\s+/g, " ").trim().toLowerCase()), (x) => [x.r.plat === "Google" ? x.r.camp + " · " + x.r.name.replace(/ · \d+$/, "") : x.r.name.replace(/\s+/g, " ").trim(), x.r.plat, x.r.ctype || ""]), (g) => g.lab.concat(g.v)));
    if (o.sec.leads) { const lm = tableModel("leads", Object.assign({}, rs, { ddList: leads })); lm.title = "Lead list"; lm.sum = true; tables.push(lm); }
    // Highlights, worded from the numbers
    const take = { win: [], watch: [], next: [] }, notes = [];
    const cre = tables.find((t) => t.title === "Creatives") || mk("c", "c", [], roll((x) => x.r.name, (x) => [x.r.name]), (g) => g.lab.concat(g.v));
    const crx = (t) => t.rows.filter((r) => !/^Other \d+ /.test(r[0])).map((r) => ({ n: r[0], sp: r[t.cols.findIndex((c) => c.h === "Spend")], l: r[t.cols.findIndex((c) => c.h === "Leads")], cv: r[t.cols.findIndex((c) => c.h === "Converted")], rv: r[t.cols.findIndex((c) => c.h === "Revenue")] }));
    const cl = crx(cre), short = (n) => (n.length > 60 ? n.slice(0, 57) + "…" : n);
    const best = cl.filter((x) => x.cv > 0).sort((p, q) => q.cv - p.cv || q.rv - p.rv)[0];
    if (best) take.win.push(`${short(best.n)}: ${best.cv} paying member${best.cv > 1 ? "s" : ""} from ${best.l} leads (${inr(best.rv)})${best.sp ? `, ${inr(best.sp / best.cv)} each` : ""}.`);
    const cheap = cl.filter((x) => x.l >= 5 && x.sp && x !== best).sort((p, q) => p.sp / p.l - q.sp / q.l)[0];
    if (cheap) take.win.push(`Cheapest leads: ${short(cheap.n)} at ${inr(cheap.sp / cheap.l)} per lead (${cheap.l} leads).`);
    const byP = ["M", "G"].map((p) => [p, stats(leads.filter((l) => l.ch === p))]).filter(([, s]) => s.leads);
    if (byP.length === 2) { const [w, o2] = byP[0][1].conv / byP[0][1].leads >= byP[1][1].conv / byP[1][1].leads ? byP : [byP[1], byP[0]]; take.win.push(`${PLAT[w[0]]} converts better: ${pct(w[1].conv, w[1].leads)} of leads vs ${pct(o2[1].conv, o2[1].leads)} on ${PLAT[o2[0]]}.`); }
    const waste = cl.filter((x) => x.sp >= 1000 && !x.cv).sort((p, q) => q.sp - p.sp).slice(0, 3);
    if (waste.length) { take.watch.push(`${inr(waste.reduce((t, x) => t + x.sp, 0))} spent on ${waste.length} creative${waste.length > 1 ? "s" : ""} with no conversion yet, led by ${short(waste[0].n)} (${inr(waste[0].sp)}).`); take.next.push(`Review or pause ${waste.map((x) => short(x.n)).slice(0, 2).join(" and ")}.`); }
    if (cheap) take.next.push(`Move budget toward ${short((best || cheap).n)}${best && cheap !== best ? ` and ${short(cheap.n)}` : ""}.`);
    const dv = (cur, prev) => (prev ? (cur - prev) / prev : null);
    if (ps && pspend && ps.leads && k.leads && k.spend) { const d = dv(k.spend / k.leads, pspend / ps.leads); if (d > 0.15) take.watch.push(`Cost per lead rose ${Math.round(d * 100)}% on the previous period, to ${inr(k.spend / k.leads)}.`); else if (d < -0.15) take.win.push(`Cost per lead fell ${Math.round(-d * 100)}% on the previous period, to ${inr(k.spend / k.leads)}.`); }
    if (ps && ps.leads) { const d = dv(k.leads, ps.leads); if (d < -0.15) take.watch.push(`Leads fell ${Math.round(-d * 100)}% on the previous period (${fmt(ps.leads)} → ${fmt(k.leads)}).`); else if (d > 0.15) take.win.push(`Leads grew ${Math.round(d * 100)}% on the previous period (${fmt(ps.leads)} → ${fmt(k.leads)}).`); }
    if (k.known && k.trials / k.known < 0.15) { take.watch.push(`Only ${pct(k.trials, k.known)} of leads attended a trial.`); take.next.push("Ask the studio team to follow up open leads and book trials faster."); }
    if (k.md != null) notes.push(k.md < 1 ? "Half of the converts bought on the day they signed up." : `Half of the converts bought within ${Math.round(k.md)} days of signing up.`);
    if (k.later) notes.push(`${k.later} more lead${k.later > 1 ? "s" : ""} from this period bought after it ended; they are not counted here.`);
    if (st.known < st.leads) notes.push(`Momence visit data covers ${fmt(st.known)} of ${fmt(st.leads)} leads, so the trial rate is out of those.`);
    ["win", "watch", "next"].forEach((x) => { take[x] = take[x].slice(0, 3); });
    const hi = take.win.map((h) => "Worked: " + h).concat(take.watch.map((h) => "Watch: " + h), take.next.map((h) => "Next: " + h));
    const delta = (cur, prev) => (prev == null || !prev ? null : (cur - prev) / prev);
    const kp = [
      { l: "Spend", v: inr(k.spend), d: delta(k.spend, pspend), good: -1 }, { l: "Leads", v: fmt(k.leads), d: ps && delta(k.leads, ps.leads), good: 1 },
      { l: "Cost per lead", v: k.leads && k.spend ? inr(k.spend / k.leads) : "–", d: ps && pspend && ps.leads && k.leads ? delta(k.spend / k.leads, pspend / ps.leads) : null, good: -1 },
      { l: "Trials", v: fmt(k.trials), s: k.known ? pct(k.trials, k.known) + " of leads with visit data" : "", d: ps && delta(k.trials, ps.trials), good: 1 },
      { l: "Converted", v: fmt(k.conv), s: pct(k.conv, k.leads) + " of leads", d: ps && delta(k.conv, ps.conv), good: 1 },
      { l: "Revenue", v: inr(k.rev), d: ps && delta(k.rev, ps.rev), good: 1 },
      { l: "Cost per conversion", v: k.conv && k.spend ? inr(k.spend / k.conv) : "–", d: ps && pspend && ps.conv && k.conv ? delta(k.spend / k.conv, pspend / ps.conv) : null, good: -1 },
      { l: "ROAS", v: k.spend ? (k.rev / k.spend).toFixed(2) + "×" : "–", d: ps && pspend ? delta(k.rev / k.spend, ps.rev / pspend) : null, good: 1 }];
    let reconR = null;
    if (o.sec.recon !== false && rs.snap && rs.snap.mw) {
      const rc = recon(rs.all, Object.assign({}, f, { plats: [] }), rs.ref, rs.snap), srcTxt = Object.entries(rc.src).sort((p2, q2) => q2[1] - p2[1]).map(([k2, v]) => `${k2} ${v}`).join(", ");
      const rows = [["All unique sign-ups in the period", rc.leads, "One per person, duplicates removed", true], ["Matched as a Momence website lead", rc.by.w || 0, "In both places"]];
      if (rc.by.x) rows.push(["Already a Momence client", rc.by.x, "Momence doesn't open a new lead for an existing client"]);
      if (rc.by.o) rows.push(["In Momence under another source", rc.by.o, srcTxt]);
      if (rc.by.b) rows.push(["Duplicate of an earlier Momence lead", rc.by.b, "Momence kept the older lead and its date"]);
      if (rc.by.a) rows.push(["Recorded later in Momence", rc.by.a, "Momence created the lead more than 2 days after the sign-up"]);
      if (rc.by.y) rows.push(["Momence profile but no lead record", rc.by.y, "Has a member profile and no lead under any source"]);
      if (rc.by.n) rows.push(["Not found in Momence", rc.by.n, "No Momence lead or client with this phone number or email"]);
      rows.push(["Momence website leads in the period", rc.mom, RLOC[o.loc][0] + ", sources 8082 (Mumbai) and 11615 (Bengaluru)", true], ["Matched to a sign-up in this period", rc.momIn, "The same people as above"]);
      if (rc.momOther) rows.push(["Matched to a sign-up in another period", rc.momOther, "The person first signed up earlier or later"]);
      if (rc.momNone) rows.push(["No sign-up on these pages", rc.momNone, "Came from another website form or was added in Momence by hand"]);
      if (rc.by.n) { take.watch.push(`${fmt(rc.by.n)} sign-up${rc.by.n > 1 ? "s are" : " is"} not in Momence at all.`); take.next.push(`Check why ${fmt(rc.by.n)} sign-up${rc.by.n > 1 ? "s" : ""} didn't reach Momence.`); hi.push("Watch: " + take.watch[take.watch.length - 1], "Next: " + take.next[take.next.length - 1]); }
      reconR = { rows, lead: `This report counts all ${fmt(rc.leads)} unique sign-ups, one per person, and every figure in it is worked out from them. ${fmt(rc.by.w || 0)} of them are Momence website leads; the other ${fmt(rc.leads - (rc.by.w || 0))} are in Momence another way or not at all, with each group's reason below. Momence's website sources hold ${fmt(rc.mom)} leads for the same period and location.`, rc };
    }
    return { k, kp, prevLabel: pl ? `${dstr(pa)} to ${dstr(pb)}` : "", hi, take, notes, tables, periodLabel, locLabel, title: "Ad performance report", ss: rs, recon: reconR };
  }
  const deltaTxt = (d) => (d == null || !isFinite(d) ? "" : (d >= 0 ? "▲ " : "▼ ") + Math.abs(Math.round(d * 100)) + "%");
  // A structured, print-quality PDF: cover with contents, executive summary with charts, Momence reconciliation,
  // numbered sections with a short read-out above each table, and a methods appendix.
  async function reportPDF(R, state) {
    await loadLib("lib/jspdf.umd.min.js", () => !!(root.jspdf && root.jspdf.jsPDF));
    await loadLib("lib/jspdf.plugin.autotable.min.js", () => !!(root.jspdf && root.jspdf.jsPDF && root.jspdf.jsPDF.API.autoTable));
    const { jsPDF } = root.jspdf, doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4", compress: true });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 42;
    const C = { ink: [24, 28, 38], ink2: [88, 94, 108], mute: [140, 146, 158], line: [226, 229, 236], soft: [246, 247, 250], navy: [15, 29, 61], teal: [37, 99, 235], meta: [84, 104, 255], google: [20, 167, 116], other: [163, 169, 179], good: [19, 128, 79], bad: [176, 52, 52], amber: [190, 120, 20] };
    const P = (s) => String(s == null ? "" : s).replace(/₹/g, "Rs ").replace(/×/g, "x").replace(/[▲]/g, "+").replace(/[▼]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/·/g, "|").replace(/→/g, "to").replace(/–/g, "-").replace(/≥/g, ">=").replace(/[^\x20-\x7E -ÿ]/g, "");
    const font = (sz, style, col) => { doc.setFont("helvetica", style || "normal"); doc.setFontSize(sz); doc.setTextColor(...(col || C.ink)); };
    const toc = []; let sec = 0, y = 0;
    const header = () => { doc.setFillColor(...C.navy); doc.rect(0, 0, W, 30, "F"); font(8.5, "bold", [255, 255, 255]); doc.text("PHYSIQUE 57", M, 19); font(8.5, "normal", [200, 206, 220]); doc.text(P(R.title + "  |  " + R.periodLabel + "  |  " + R.locLabel), M + 78, 19); };
    const newPage = () => { doc.addPage(); header(); y = 58; };
    const need = (h) => { if (y + h > H - 46) newPage(); };
    const heading = (title, lead) => {
      need(70); sec++; toc.push([sec + ". " + title, doc.internal.getNumberOfPages()]);
      doc.setFillColor(...C.teal); doc.rect(M, y - 11, 4, 18, "F");
      font(15, "bold"); doc.text(P(sec + ". " + title), M + 12, y + 3); y += 18;
      if (lead) { font(9.5, "normal", C.ink2); const ls = doc.splitTextToSize(P(lead), W - 2 * M); doc.text(ls, M, y + 4); y += ls.length * 12 + 4; }
      y += 6;
    };
    const kpiCard = (x, yy, w, h, t) => {
      doc.setDrawColor(...C.line); doc.setFillColor(255, 255, 255); doc.roundedRect(x, yy, w, h, 6, 6, "FD");
      font(8.5, "normal", C.mute); doc.text(P(t.l.toUpperCase()), x + 12, yy + 17);
      font(19, "bold"); doc.text(P(t.v), x + 12, yy + 43);
      if (t.d != null && isFinite(t.d)) { const good = (t.d >= 0 ? 1 : -1) * t.good > 0; font(8.5, "bold", good ? C.good : C.bad); doc.text(P(deltaTxt(t.d)), x + w - 12, yy + 17, { align: "right" }); }
      if (t.s) { font(7.8, "normal", C.mute); doc.text(P(t.s), x + 12, yy + h - 9); }
    };
    const hbar = (x, yy, w, label, val, max, col, txt) => { font(8.5, "normal", C.ink2); doc.text(P(label), x, yy + 8); const bx = x + 110, bw = w - 110 - 70; doc.setFillColor(...C.soft); doc.rect(bx, yy, bw, 10, "F"); doc.setFillColor(...col); doc.rect(bx, yy, Math.max(1.5, (bw * val) / (max || 1)), 10, "F"); font(8.5, "bold"); doc.text(P(txt), x + w, yy + 8, { align: "right" }); };
    // Report tables, laid out for the page: one wide name column with a grey context line, short columns that never wrap, numbers right-aligned
    const PDF_DROP = new Set(["Impressions", "Clicks", "Trial rate", "Leads with visit data", "Cost per trial", "Revenue per convert", "Form submissions", "Momence profile", "Match", "Why not in Momence", "Days to trial", "City"]);
    const PDF_LAB = { Spend: "Spend", CTR: "CTR", Leads: "Leads", "Cost per lead": "CPL", Trials: "Trials", Converted: "Conv.", "Lead to conversion": "Conv. rate", Revenue: "Revenue", "Cost per conversion": "CAC", ROAS: "ROAS", "Share of leads": "Share", "Signed up": "Signed up", Platform: "Platform", "Momence lead": "Momence", "Momence stage": "Stage", Trial: "Trial", Bought: "Bought", "First purchase": "First buy", "Days to buy": "Days to buy", Studio: "Studio", "Real leads": "Leads", "Google's conversions": "Google count" };
    const fitLines = (txt, w, max, sz, style) => {
      doc.setFont("helvetica", style); doc.setFontSize(sz);
      const parts = String(txt).match(/[^\s_\-|/]+[\s_\-|/]*|[\s_\-|/]+/g) || [""], lines = []; let cur = "";
      for (const p of parts) {
        if (doc.getTextWidth(cur + p) <= w || !cur) { cur += p; while (doc.getTextWidth(cur) > w && cur.length > 1) { let k = cur.length; while (k > 1 && doc.getTextWidth(cur.slice(0, k)) > w) k--; lines.push(cur.slice(0, k)); cur = cur.slice(k); } }
        else { lines.push(cur.trimEnd()); cur = p; }
      }
      if (cur) lines.push(cur.trimEnd());
      if (lines.length > max) { let last = lines[max - 1]; while (last && doc.getTextWidth(last + "...") > w) last = last.slice(0, -1); lines.length = max; lines[max - 1] = last + "..."; }
      return lines;
    };
    const table = (t) => {
      const H2 = (h) => t.cols.findIndex((c) => c.h === h), isList = t.title === "Lead list";
      const nameI = isList ? H2("Ad") : 0, metaH = isList ? ["Studio", "Campaign"] : t.cols.filter((c, i) => i !== 0 && c.t === "text").map((c) => c.h).sort((a, b) => { const o = (h) => { const k = ["Platform", "Format", "Stage group", "City"].indexOf(h); return k < 0 ? 9 : k; }; return o(a) - o(b); });
      const shortH = isList ? ["Signed up", "Platform", "Momence lead", "Momence stage", "Trial", "Bought", "First purchase"] : [];
      const metaI = metaH.map(H2).filter((i) => i >= 0), tot0 = totalsRow(t);
      const empty = (i) => t.rows.every((r) => r[i] == null || r[i] === "" || r[i] === 0) && !(tot0 && tot0[i]);
      const numI = t.cols.map((c, i) => i).filter((i) => t.cols[i].t !== "text" && !PDF_DROP.has(t.cols[i].h) && !(isList && t.cols[i].hide) && !empty(i));
      const shortI = shortH.map(H2).filter((i) => i >= 0 && !empty(i));
      const idx = [nameI].concat(shortI, numI), li = H2("Leads"), si = H2("Spend");
      // Rows with spend but no leads fold into one line when the table is long
      let rows = t.rows;
      if (!isList && li >= 0 && rows.length > 14) {
        const zero = rows.filter((r) => !r[li]); if (zero.length > 2) {
          const agg = t.cols.map((c, i) => (c.t === "text" ? "" : null)); agg[0] = `${zero.length} more with spend and no leads`; if (si >= 0) agg[si] = zero.reduce((s, r) => s + (r[si] || 0), 0); agg[li] = 0;
          rows = rows.filter((r) => r[li]).concat([Object.assign(agg, { _agg: true })]);
        }
      }
      const tot = tot0;
      const lab = (i) => P(PDF_LAB[t.cols[i].h] || SHORT[t.cols[i].h] || t.cols[i].h);
      const cellTxt = (r, i) => { const c = t.cols[i], v = r[i]; if (c.h === "ROAS" && (!v || !isFinite(v))) return "-"; if (v === 0 && /inr|ratio/.test(c.t) && c.h !== "Revenue") return "-"; return P(fmtCell(v, c.t, true)); };
      const avail = W - 2 * M; let fs = 7.8, widths;
      const measure = (sz) => {
        const pad = 12; widths = idx.map((i, j) => {
          if (j === 0) return 0;
          doc.setFont("helvetica", "bold"); doc.setFontSize(sz - 0.4); let w = doc.getTextWidth(lab(i));
          doc.setFont("helvetica", "normal"); doc.setFontSize(sz);
          for (const r of rows) w = Math.max(w, doc.getTextWidth(cellTxt(r, i)));
          if (tot) { doc.setFont("helvetica", "bold"); w = Math.max(w, doc.getTextWidth(j === 0 ? "Total" : cellTxt(tot, i))); }
          return Math.min(t.cols[i].t === "text" ? 104 : 90, Math.ceil(w + pad));
        });
        widths[0] = avail - widths.reduce((a, b) => a + b, 0);
      };
      measure(fs); if (widths[0] < 190) { fs = 7; measure(fs); } if (widths[0] < 150) { fs = 6.4; measure(fs); }
      const nameW = widths[0] - 12, metaOf = (r) => metaI.map((i) => r[i]).filter((v) => v != null && v !== "").map((v) => P(v)).join("  |  ");
      const body = rows.map((r) => idx.map((i, j) => {
        if (j > 0) return cellTxt(r, i);
        const nm = fitLines(P(r[i] == null ? "" : r[i]), nameW, 2, fs, r._agg ? "italic" : "bold"), meta = r._agg ? "" : metaOf(r);
        return meta ? nm.concat(["."]).join("\n") : nm.join("\n");
      }));
      need(60);
      const roasI = idx.indexOf(H2("ROAS")), convI = idx.indexOf(H2("Converted")), revI = idx.indexOf(H2("Revenue"));
      const metaLine = rows.map((r) => !r._agg && !!metaOf(r));
      doc.autoTable({ startY: y, head: [idx.map(lab)], body, foot: tot ? [idx.map((i, j) => (j === 0 ? "Total" : cellTxt(tot, i)))] : undefined,
        theme: "plain", showFoot: "lastPage", showHead: "everyPage", margin: { left: M, right: M, top: 50, bottom: 46 }, tableWidth: avail,
        rowPageBreak: "avoid", styles: { font: "helvetica", fontSize: fs, cellPadding: { top: 4, bottom: 4, left: 6, right: 6 }, textColor: C.ink, overflow: "linebreak", valign: "middle", lineColor: [236, 238, 243], lineWidth: { bottom: 0.5 }, minCellHeight: 18 },
        headStyles: { fillColor: C.navy, textColor: 255, fontStyle: "bold", fontSize: fs - 0.4, lineWidth: 0, valign: "middle", cellPadding: { top: 6, bottom: 6, left: 6, right: 6 } },
        footStyles: { fillColor: [234, 238, 245], textColor: C.ink, fontStyle: "bold", lineWidth: { top: 1 }, lineColor: C.navy },
        alternateRowStyles: { fillColor: [249, 250, 252] },
        columnStyles: Object.fromEntries(idx.map((i, j) => [j, { halign: j === 0 || t.cols[i].t === "text" ? "left" : "right", cellWidth: widths[j], overflow: j === 0 ? "linebreak" : "ellipsize" }])),
        didParseCell: (d) => {
          const j = d.column.index;
          if (d.section !== "body") { d.cell.styles.halign = j === 0 || t.cols[idx[j]].t === "text" ? "left" : "right"; return; }
          const r = rows[d.row.index], v = r[idx[j]];
          if (j === 0) { d.cell.styles.fontStyle = r._agg ? "italic" : "bold"; d.cell.styles.valign = "top"; if (r._agg) d.cell.styles.textColor = C.mute; return; }
          if ((v === 0 || v == null || cellTxt(r, idx[j]) === "-") && t.cols[idx[j]].t !== "text") d.cell.styles.textColor = C.mute;
          if (j === roasI && v && isFinite(v)) { d.cell.styles.textColor = v >= 1 ? C.good : C.ink2; if (v >= 1) d.cell.styles.fontStyle = "bold"; }
          if (j === convI && v > 0) { d.cell.styles.textColor = C.good; d.cell.styles.fontStyle = "bold"; }
          if (j === revI && v > 0) d.cell.styles.textColor = C.ink;
        },
        didDrawCell: (d) => {
          if (d.section !== "body" || d.column.index !== 0 || !metaLine[d.row.index]) return;
          const c = d.cell, lines = c.text.length, lh = c.styles.fontSize * doc.getLineHeightFactor(), pad = 6, top = c.y + 4, ly = top + (lines - 1) * lh;
          const fill = c.styles.fillColor; if (Array.isArray(fill)) doc.setFillColor(...fill); else doc.setFillColor(255, 255, 255);
          doc.rect(c.x + 1, ly - 0.5, c.width - 2, lh + 1, "F");
          font(fs - 1.2, "normal", C.mute); const meta = fitLines(metaOf(rows[d.row.index]), c.width - 2 * pad, 1, fs - 1.2, "normal")[0];
          doc.text(meta, c.x + pad, ly + lh * 0.78);
        },
        didDrawPage: (d) => { if (d.pageNumber > 1 || doc.internal.getNumberOfPages() > 1) header(); } });
      y = doc.lastAutoTable.finalY + 22;
    };
    const readout = (t, noun) => {
      const ci = (h) => t.cols.findIndex((c) => c.h === h), rows = t.rows.map((r) => ({ n: r[0], l: r[ci("Leads")] || 0, cv: r[ci("Converted")] || 0, sp: r[ci("Spend")] || 0, rv: r[ci("Revenue")] || 0 }));
      const bl = rows.slice().sort((a, b) => b.l - a.l)[0], bc = rows.filter((r) => r.cv).sort((a, b) => b.cv - a.cv || b.rv - a.rv)[0], cheap = rows.filter((r) => r.l >= 5 && r.sp).sort((a, b) => a.sp / a.l - b.sp / b.l)[0];
      const out = [];
      if (bl) out.push(`${rows.length} ${noun}${rows.length === 1 ? "" : "s"} ran. ${bl.n} brought the most leads (${fmt(bl.l)}).`);
      if (bc) out.push(`${bc.n} brought the most paying members (${bc.cv}, worth ${inr(bc.rv)}).`);
      if (cheap && cheap !== bl) out.push(`Lowest cost per lead with 5 or more leads: ${cheap.n} at ${inr(cheap.sp / cheap.l)}.`);
      return out.join(" ");
    };

    // ---- Cover
    doc.setFillColor(...C.navy); doc.rect(0, 0, W, H, "F");
    doc.setFillColor(...C.teal); doc.rect(M, 96, 56, 4, "F");
    font(11, "bold", [210, 216, 230]); doc.text("PHYSIQUE 57", M, 80);
    font(34, "bold", [255, 255, 255]); doc.text(P(R.title), M, 140);
    font(15, "normal", [220, 226, 238]); doc.text(P(R.periodLabel), M, 170); doc.text(P(R.locLabel), M, 192);
    font(9.5, "normal", [160, 168, 186]); doc.text(P("Prepared " + new Date().toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short" }) + (state.live ? " from live data" : " from the latest snapshot")), M, 218);
    if (R.prevLabel) doc.text(P("Changes compare with the previous period: " + R.prevLabel), M, 232);
    // headline numbers on the cover
    const cov = [["Leads", fmt(R.k.leads)], ["Converted", fmt(R.k.conv)], ["Revenue", inr(R.k.rev)], ["Spend", inr(R.k.spend)]];
    cov.forEach(([l, v], i) => { const x = M + i * 150; font(8.5, "normal", [160, 168, 186]); doc.text(P(l.toUpperCase()), x, 300); font(20, "bold", [255, 255, 255]); doc.text(P(v), x, 324); });
    font(9, "bold", [210, 216, 230]); doc.text("CONTENTS", W - M - 260, 80);
    const tocY = 100;

    // ---- Executive summary
    newPage();
    if (R.sec.sum) {
      heading("Executive summary", `Unique leads (one per person, duplicates removed) from Physique 57's sign-up pages, followed into Momence for trials and qualified purchases.`);
      const cw = (W - 2 * M - 3 * 12) / 4, ch = 66;
      R.kp.forEach((t, i) => kpiCard(M + (i % 4) * (cw + 12), y + Math.floor(i / 4) * (ch + 12), cw, ch, t));
      y += Math.ceil(R.kp.length / 4) * (ch + 12) + 8;
      // Funnel and platform split
      need(140); const colW = (W - 2 * M - 24) / 2, y0 = y;
      font(10.5, "bold"); doc.text("Lead to member", M, y0 + 4);
      const fmax = R.k.leads || 1;
      hbar(M, y0 + 18, colW, "Leads", R.k.leads, fmax, C.navy, fmt(R.k.leads));
      hbar(M, y0 + 38, colW, "With visit data", R.k.known, fmax, [120, 130, 160], fmt(R.k.known));
      hbar(M, y0 + 58, colW, "Attended a trial", R.k.trials, fmax, C.teal, fmt(R.k.trials) + "  (" + pct(R.k.trials, R.k.known) + ")");
      hbar(M, y0 + 78, colW, "Converted", R.k.conv, fmax, C.good, fmt(R.k.conv) + "  (" + pct(R.k.conv, R.k.leads) + ")");
      font(10.5, "bold"); doc.text("By platform", M + colW + 24, y0 + 4);
      const pt = R.tables.find((t) => t.title === "Platforms"); if (pt) { const li = pt.cols.findIndex((c) => c.h === "Leads"), ci2 = pt.cols.findIndex((c) => c.h === "Converted"), mx = Math.max(1, ...pt.rows.map((r) => r[li])); pt.rows.forEach((r, i) => hbar(M + colW + 24, y0 + 18 + i * 20, colW, r[0], r[li], mx, r[0] === "Meta" ? C.meta : r[0] === "Google" ? C.google : C.other, fmt(r[li]) + " leads, " + fmt(r[ci2]) + " conv.")); }
      y = y0 + 104;
      if (R.hi.length) {
        need(40); font(10.5, "bold"); doc.text("Key takeaways", M, y); y += 14;
        for (const h of R.hi) { const ls = doc.splitTextToSize(P(h), W - 2 * M - 16); need(ls.length * 12 + 6); doc.setFillColor(...C.teal); doc.circle(M + 3, y - 3, 2, "F"); font(9.5, "normal"); doc.text(ls, M + 12, y); y += ls.length * 12 + 5; }
      }
    }
    // ---- Momence reconciliation
    if (R.recon && R.sec.recon !== false) {
      y += 8; heading("Leads against Momence", R.recon.lead);
      const rc = R.recon;
      const rows = rc.rows.map((r) => [r[0], fmt(r[1]), r[2]]);
      doc.autoTable({ startY: y, head: [["", "Leads", "What it means"]], body: rows, theme: "plain", margin: { left: M, right: M, top: 50, bottom: 46 },
        styles: { font: "helvetica", fontSize: 8.4, cellPadding: 5, textColor: C.ink, lineColor: C.line, lineWidth: { bottom: 0.5 } }, headStyles: { fillColor: C.navy, textColor: 255, fontStyle: "bold" },
        columnStyles: { 0: { cellWidth: 230, fontStyle: "bold" }, 1: { cellWidth: 60, halign: "right" }, 2: { cellWidth: "auto", textColor: C.ink2 } },
        didParseCell: (d) => { if (d.section === "body" && rc.rows[d.row.index][3]) { d.cell.styles.fillColor = [234, 238, 245]; d.cell.styles.fontStyle = "bold"; } if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "right"; },
        didDrawPage: () => header() });
      y = doc.lastAutoTable.finalY + 22;
    }
    // ---- Sections
    const blurb = { "Momence stages": "Where each counted lead stands in Momence today, from the stage on its Momence lead, grouped into Converted, Trial completed, Trial scheduled, Disqualified, Unresponsive/unreachable, Open and Lost.", Platforms: "", Studios: "Trials and conversions by the studio each lead chose. Spend is tracked by campaign, so it is not split by studio.", Campaigns: null, "Ad sets and ad groups": null, Ads: null, Creatives: "The same creative rolled up across every ad set and campaign that ran it.", "Lead list": "Every unique lead in the period, newest first." };
    const noun = { Platforms: "platform", Campaigns: "campaign", "Ad sets and ad groups": "ad set or ad group", Ads: "ad", Creatives: "creative" };
    for (const t of R.tables) {
      const lead = (blurb[t.title] || "") + (noun[t.title] ? (blurb[t.title] ? " " : "") + readout(t, noun[t.title]) : "");
      if (y > 120 && y > H - 220) newPage(); else y += 6;
      heading(t.title === "Platforms" ? "Platform performance" : t.title === "Studios" ? "Studio performance" : t.title === "Momence stages" ? "Leads by Momence stage" : t.title === "Campaigns" ? "Campaign performance" : t.title === "Ad sets and ad groups" ? "Ad set and ad group performance" : t.title === "Ads" ? "Ad performance" : t.title === "Creatives" ? "Creative performance" : t.title, lead);
      table(t, { firstW: t.title === "Lead list" ? 70 : t.title === "Ads" ? 130 : 160 });
    }
    // ---- Methods
    newPage(); heading("How the numbers are counted");
    const notes = [["Leads", "One per person: submissions are matched by phone number, then by email, and the first submission decides the ad and the date. Every unique sign-up counts. Each is also checked against Momence's website leads (source 8082 for Mumbai, 11615 for Bengaluru), and the Momence match, its reason and the lead's Momence stage show beside it. Repeat submissions are never counted again."], ["Trials", "The first checked-in Momence class on or after the sign-up day. The trial rate is out of leads whose Momence visits have loaded."], ["Conversions", "A lead converts with their first qualified Momence sale on or after signing up and by the last day of the period: payment succeeded, value above zero, and not retail, money credits, 2 for 1, intro or complimentary offers. This matches the Qualified Sales sheet."], ["Revenue", "All qualified sales by those converts after they signed up."], ["Spend", "Meta spend per ad from the Creative Performance sheet and Google spend from the Google Ads account. For part of an ad's life, Meta spend is spread evenly over the days it ran and Google spend follows each campaign's daily cost. Impressions and clicks are spread the same way."], ["Momence match", "Each lead is looked up among Momence customer leads by phone number and email. The website sources are 8082 for Mumbai and 11615 for Bengaluru."], ["Changes", "Each change compares with the period of the same length just before, or with the previous calendar month for monthly reports."]];
    if (R.notes && R.notes.length) notes.push(["About this period", R.notes.join(" ")]);
    for (const [k2, v] of notes) { const ls = doc.splitTextToSize(P(v), W - 2 * M - 120); need(ls.length * 12 + 10); font(9.5, "bold"); doc.text(P(k2), M, y); font(9.5, "normal", C.ink2); doc.text(ls, M + 120, y); y += ls.length * 12 + 9; }
    // ---- Contents on the cover, then page numbers
    doc.setPage(1);
    toc.forEach(([t, p], i) => { const yy = tocY + i * 20; font(10.5, "normal", [235, 238, 245]); doc.text(P(t), W - M - 260, yy); font(10.5, "bold", [235, 238, 245]); doc.text(String(p), W - M, yy, { align: "right" }); doc.setDrawColor(70, 80, 110); doc.setLineWidth(0.4); doc.line(W - M - 260, yy + 6, W - M, yy + 6); });
    const np = doc.internal.getNumberOfPages();
    for (let i = 2; i <= np; i++) { doc.setPage(i); doc.setDrawColor(...C.line); doc.setLineWidth(0.5); doc.line(M, H - 32, W - M, H - 32); font(7.8, "normal", C.mute); doc.text("Physique 57  |  Confidential: for internal use", M, H - 18); doc.text("Page " + i + " of " + np, W - M, H - 18, { align: "right" }); }
    return new Uint8Array(doc.output("arraybuffer"));
  }
  async function reportXLSX(R, state) {
    await loadLib("lib/xlsx-style.min.js", () => !!root.XLSX);
    const X = root.XLSX, wb = X.utils.book_new(), ink = "1F2430", line = { style: "thin", color: { rgb: "D9DCE3" } };
    const sum = [["Physique 57 · " + R.title], [R.periodLabel + " · " + R.locLabel], ["Generated " + new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) + (R.prevLabel ? " · changes compare with " + R.prevLabel : "")], [], ["Measure", "Value", "Change vs previous"]];
    R.kp.forEach((t) => sum.push([t.l, t.v, deltaTxt(t.d)]));
    sum.push([], ["Highlights"]); R.hi.forEach((h) => sum.push([h]));
    const ws0 = X.utils.aoa_to_sheet(sum); ws0["!cols"] = [{ wch: 26 }, { wch: 18 }, { wch: 22 }];
    const st = (a, s) => { if (ws0[a]) ws0[a].s = s; };
    st("A1", { font: { bold: true, sz: 18, color: { rgb: ink } } }); st("A2", { font: { sz: 11, color: { rgb: "555B66" } } }); st("A3", { font: { italic: true, sz: 9, color: { rgb: "8A909B" } } });
    ["A5", "B5", "C5"].forEach((a) => st(a, { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { patternType: "solid", fgColor: { rgb: ink } } }));
    R.kp.forEach((t, i) => { st("A" + (6 + i), { font: { color: { rgb: "555B66" } }, border: { bottom: line } }); st("B" + (6 + i), { font: { bold: true, sz: 12 }, alignment: { horizontal: "right" }, border: { bottom: line } }); const good = t.d != null && (t.d >= 0 ? 1 : -1) * t.good > 0; st("C" + (6 + i), { font: { color: { rgb: t.d == null ? "8A909B" : good ? "13804F" : "A03030" } }, alignment: { horizontal: "right" }, border: { bottom: line } }); });
    st("A" + (7 + R.kp.length), { font: { bold: true, sz: 13 } });
    ws0["!merges"] = [0, 1, 2].map((r) => ({ s: { r, c: 0 }, e: { r, c: 2 } })).concat(R.hi.map((h, i) => ({ s: { r: 7 + R.kp.length + i, c: 0 }, e: { r: 7 + R.kp.length + i, c: 2 } })));
    R.hi.forEach((h, i) => st("A" + (8 + R.kp.length + i), { alignment: { wrapText: true, vertical: "top" } }));
    ws0["!rows"] = sum.map((r, i) => (i >= 7 + R.kp.length ? { hpt: 32 } : {}));
    X.utils.book_append_sheet(wb, ws0, "Summary");
    if (R.recon && R.sec.recon !== false) {
      const aoa = [["Leads against Momence"], [R.recon.lead], [], ["", "Leads", "What it means"]].concat(R.recon.rows.map((r) => [r[0], r[1], r[2]]));
      const wr = X.utils.aoa_to_sheet(aoa); wr["!cols"] = [{ wch: 42 }, { wch: 10 }, { wch: 80 }]; wr["!merges"] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: 2 } }];
      if (wr.A1) wr.A1.s = { font: { bold: true, sz: 15, color: { rgb: ink } } }; if (wr.A2) wr.A2.s = { alignment: { wrapText: true, vertical: "top" }, font: { color: { rgb: "555B66" } } };
      ["A4", "B4", "C4"].forEach((a3) => { if (wr[a3]) wr[a3].s = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { patternType: "solid", fgColor: { rgb: "1B2238" } } }; });
      R.recon.rows.forEach((r, i) => { const rr = 5 + i, hd = !!r[3]; ["A", "B", "C"].forEach((cc) => { const a3 = cc + rr; if (wr[a3]) wr[a3].s = { font: { bold: hd || cc === "A", color: { rgb: cc === "C" ? "585E6C" : ink } }, fill: hd ? { patternType: "solid", fgColor: { rgb: "EAEEF5" } } : undefined, alignment: { horizontal: cc === "B" ? "right" : "left", wrapText: cc === "C" }, numFmt: cc === "B" ? "#,##0" : undefined, border: { bottom: line } }; }); });
      wr["!rows"] = [{ hpt: 22 }, { hpt: 34 }];
      X.utils.book_append_sheet(wb, wr, "Momence check");
    }
    for (const t of R.tables) {
      const one = await xlsxOf(Object.assign({}, t, { title: t.title }), Object.assign({}, state, { f: R.ss.f }));
      const wbt = X.read(one, { type: "array", cellStyles: true }); const sh = wbt.Sheets[wbt.SheetNames[0]];
      X.utils.book_append_sheet(wb, sh, t.title.replace(/[\\/?*:[\]]/g, "").slice(0, 31));
    }
    wb.Props = { Title: R.title, Author: "Physique 57", Company: "Physique 57 India" };
    return new Uint8Array(X.write(wb, { type: "array", bookType: "xlsx", cellStyles: true }));
  }
  function reportHTMLDoc(R) {
    const secs = []; let n = 0, part = "";
    const add = (id, title, lead, body, pt) => { n++; const head = pt && pt !== part ? `<div class="part">${esc(pt)}</div>` : ""; if (pt) part = pt; secs.push({ id, t: n + ". " + title, pt: head ? pt : "", html: `${head}<section id="${id}"><h2><span>${n}</span> ${esc(title)}</h2>${lead ? `<p class="lead">${esc(lead)}</p>` : ""}${body}</section>` }); };
    const tableH = (t) => {
      const DROP = new Set(["Impressions", "Clicks", "CTR", "Trial rate", "Leads with visit data", "Cost per trial", "Revenue per convert", "Form submissions", "Momence profile", "Match", "Days to trial", "City"]), isList = t.title === "Lead list", H2 = (h) => t.cols.findIndex((c) => c.h === h);
      const nameI = isList ? H2("Ad") : 0, metaI = (isList ? ["Studio", "Campaign"].map(H2) : t.cols.map((c, i) => (i && c.t === "text" ? i : -1))).filter((i) => i >= 0);
      const tot = totalsRow(t), empty = (i) => t.rows.every((r) => r[i] == null || r[i] === "" || r[i] === 0) && !(tot && tot[i]);
      const shortI = isList ? ["Signed up", "Platform", "Momence lead", "Momence stage", "Trial", "Bought", "First purchase"].map(H2).filter((i) => i >= 0) : [];
      const idx = [nameI].concat(shortI, t.cols.map((c, i) => i).filter((i) => t.cols[i].t !== "text" && !DROP.has(t.cols[i].h) && !(isList && t.cols[i].hide) && !empty(i)));
      const ri = H2("ROAS"), cvi = H2("Converted");
      const cell = (r, i) => { const c = t.cols[i], v = r[i]; if (c.h === "ROAS" && (!v || !isFinite(v))) return "–"; if (v === 0 && /inr|ratio/.test(c.t) && c.h !== "Revenue") return "–"; return fmtCell(v, c.t); };
      const head = idx.map((i, j) => `<th class="${j === 0 || t.cols[i].t === "text" ? "" : "n"}">${esc(SHORT[t.cols[i].h] || t.cols[i].h)}</th>`).join("");
      const body = t.rows.map((r) => `<tr>${idx.map((i, j) => { if (j === 0) { const meta = metaI.map((k) => r[k]).filter((v) => v != null && v !== "").join("  ·  "); return `<td class="nm"><b>${esc(r[i] == null ? "" : r[i])}</b>${meta ? `<small>${esc(meta)}</small>` : ""}</td>`; }
        const v = r[i], txt = cell(r, i); let cls = t.cols[i].t === "text" ? "t" : "n"; if (txt === "–" || v === 0) cls += " z"; if (i === ri && v >= 1) cls += " g b"; if (i === cvi && v > 0) cls += " g b"; return `<td class="${cls}">${esc(txt)}</td>`; }).join("")}</tr>`).join("");
      const foot = tot ? `<tfoot><tr>${idx.map((i, j) => `<td class="${j === 0 || t.cols[i].t === "text" ? "" : "n"}">${j === 0 ? "Total" : esc(cell(tot, i))}</td>`).join("")}</tr></tfoot>` : "";
      const capN = t.capped ? `<p class="cap">Top ${t.capped} of ${fmt(t.of)} by leads; the rest are combined in the last row.</p>` : "";
      return capN + `<div class="sc"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
    };
    const bar = (lab, v, max, col, txt) => `<div class="bar"><span>${esc(lab)}</span><i><b style="width:${Math.max(0.5, (v / (max || 1)) * 100)}%;background:${col}"></b></i><em>${esc(txt)}</em></div>`;
    if (R.sec.sum) {
      const kp = `<div class="kp">${R.kp.map((t) => { const good = t.d != null && (t.d >= 0 ? 1 : -1) * t.good > 0; return `<div class="k"><span>${esc(t.l)}</span><b>${esc(t.v)}</b>${t.d != null && isFinite(t.d) ? `<i class="${good ? "g" : "r"}">${deltaTxt(t.d)}</i>` : ""}${t.s ? `<small>${esc(t.s)}</small>` : ""}</div>`; }).join("")}</div>`;
      const pt = R.tables.find((t) => t.title === "Platforms"); let plat = "";
      if (pt) { const li = pt.cols.findIndex((c) => c.h === "Leads"), ci2 = pt.cols.findIndex((c) => c.h === "Converted"), mx = Math.max(1, ...pt.rows.map((r) => r[li])); plat = pt.rows.map((r) => bar(r[0], r[li], mx, r[0] === "Meta" ? "#5468ff" : r[0] === "Google" ? "#14a774" : "#a3a9b3", `${fmt(r[li])} leads, ${fmt(r[ci2])} conv.`)).join(""); }
      const fun = bar("Leads", R.k.leads, R.k.leads, "#0f1d3d", fmt(R.k.leads)) + bar("With visit data", R.k.known, R.k.leads, "#7882a0", fmt(R.k.known)) + bar("Attended a trial", R.k.trials, R.k.leads, "#3b82f6", `${fmt(R.k.trials)} (${pct(R.k.trials, R.k.known)})`) + bar("Converted", R.k.conv, R.k.leads, "#13804f", `${fmt(R.k.conv)} (${pct(R.k.conv, R.k.leads)})`);
      const tk = R.take || { win: [], watch: [], next: [] }, card = (cls, h, list) => list.length ? `<div class="tk ${cls}"><h3>${h}</h3><ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
      if (tk.win.length + tk.watch.length + tk.next.length) add("takeaways", "Key takeaways", "", `<div class="tks">${card("w", "What worked", tk.win)}${card("x", "Watch", tk.watch)}${card("n", "Next steps", tk.next)}</div>`, "Overview");
      add("summary", "Headline numbers", "Unique leads (one per person) from the sign-up pages, followed into Momence for trials and purchases.", `${kp}<div class="two"><div><h3>Lead to member</h3>${fun}</div><div><h3>By platform</h3>${plat}</div></div>`, "Overview");
    }
    if (R.recon && R.sec.recon !== false) add("momence", "Leads against Momence", R.recon.lead, `<div class="sc"><table class="rc"><thead><tr><th></th><th class="n">Leads</th><th>What it means</th></tr></thead><tbody>${R.recon.rows.map((r) => `<tr class="${r[3] ? "hd" : ""}"><td class="b">${esc(r[0])}</td><td class="n">${fmt(r[1])}</td><td class="m">${esc(r[2])}</td></tr>`).join("")}</tbody></table></div>`, "Overview");
    const T = { Platforms: "Platform performance", Studios: "Studio performance", "Momence stages": "Leads by Momence stage", Campaigns: "Campaign performance", "Ad sets and ad groups": "Ad set and ad group performance", Ads: "Ad performance", Creatives: "Creative performance", "Lead list": "Lead list" };
    const PART = { Platforms: "Where leads came from", Studios: "Where leads came from", "Momence stages": "Where leads came from", Campaigns: "What drove results", "Ad sets and ad groups": "What drove results", Ads: "What drove results", Creatives: "What drove results", "Lead list": "Appendix" };
    const ORD = ["Platforms", "Studios", "Momence stages", "Campaigns", "Ad sets and ad groups", "Creatives", "Ads", "Lead list"];
    R.tables.slice().sort((p, q) => ORD.indexOf(p.title) - ORD.indexOf(q.title)).forEach((t) => add(t.title.toLowerCase().replace(/[^a-z]+/g, "-"), T[t.title] || t.title, t.note || (t.title === "Creatives" ? "Each creative rolled up across every ad set and campaign that ran it." : t.title === "Lead list" ? "Every unique lead in the period." : ""), tableH(t), PART[t.title] || "Details"));
    add("method", "How the numbers are counted", (R.notes || []).join(" "), `<dl><dt>Leads</dt><dd>One per person: submissions are matched by phone number, then email, and the first submission decides the ad and the date. Every unique sign-up counts. Each is also checked against Momence's website leads (source 8082 for Mumbai, 11615 for Bengaluru), and the Momence match, its reason and the lead's Momence stage show beside it. Repeat submissions are never counted again.</dd><dt>Trials</dt><dd>The first checked-in Momence class on or after the sign-up day, out of leads whose visits have loaded.</dd><dt>Conversions</dt><dd>The first qualified Momence sale on or after signing up and by the period's last day: payment succeeded, value above zero, not retail, money credits, 2 for 1, intro or complimentary offers.</dd><dt>Spend</dt><dd>Meta's per-ad spend spread over the days each ad ran; Google's by each campaign's daily cost. Impressions and clicks are spread the same way.</dd><dt>Momence match</dt><dd>Each lead is looked up among Momence customer leads by phone number and email. Website sources are 8082 for Mumbai and 11615 for Bengaluru.</dd></dl>`, "Appendix");
    const cover = `<header class="cover"><div class="in"><div class="brand">PHYSIQUE 57</div><h1>${esc(R.title)}</h1><p class="per">${esc(R.periodLabel)}</p><p class="loc">${esc(R.locLabel)}</p><p class="meta">Prepared ${esc(new Date().toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short" }))}${R.prevLabel ? " · changes compare with " + esc(R.prevLabel) : ""}</p>
      <div class="hl">${[["Leads", fmt(R.k.leads)], ["Converted", fmt(R.k.conv)], ["Revenue", inr(R.k.rev)], ["Spend", inr(R.k.spend)]].map(([l, v]) => `<div><span>${l}</span><b>${esc(v)}</b></div>`).join("")}</div></div>
      <nav><div class="brand">CONTENTS</div>${secs.map((s2) => `${s2.pt ? `<small>${esc(s2.pt)}</small>` : ""}<a href="#${s2.id}">${esc(s2.t)}</a>`).join("")}</nav></header>`;
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(R.title)} · ${esc(R.periodLabel)}</title><style>
:root{--ink:#181c26;--ink2:#585e6c;--mute:#8c929e;--line:#e2e5ec;--soft:#f6f7fa;--navy:#0f1d3d;--teal:#2563eb}*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif;color:var(--ink);background:#eef0f4}
.cover{background:var(--navy);color:#fff;display:grid;grid-template-columns:1.4fr 1fr;gap:40px;padding:56px 56px 48px}.brand{font-size:12px;letter-spacing:.16em;color:#c8cfdf;font-weight:700}.cover h1{font-size:40px;line-height:1.1;margin:14px 0 18px;letter-spacing:-.01em}.cover h1::before{content:"";display:block;width:56px;height:4px;background:var(--teal);margin-bottom:22px}.per{font-size:18px;margin:0}.loc{font-size:16px;margin:4px 0 0;color:#dce2ee}.meta{font-size:12.5px;color:#9ea7bb;margin-top:14px}
.hl{display:flex;gap:36px;margin-top:34px;flex-wrap:wrap}.hl span{display:block;font-size:11px;letter-spacing:.08em;color:#9ea7bb;text-transform:uppercase}.hl b{font-size:26px}
nav{border-left:1px solid #39425e;padding-left:28px}nav a{display:block;color:#e6eaf2;text-decoration:none;padding:9px 0;border-bottom:1px solid #39425e;font-size:14px}nav a:hover{color:#fff}
main{max-width:1240px;margin:0 auto;padding:28px 24px 64px}section{background:#fff;border-radius:16px;padding:26px 28px;margin-top:18px;box-shadow:0 1px 2px rgba(20,25,40,.05)}
h2{font-size:21px;margin:0 0 4px;display:flex;align-items:center;gap:10px}h2 span{color:#fff;background:var(--teal);border-radius:8px;font-size:13px;padding:3px 8px}h3{font-size:14px;margin:20px 0 10px}.lead{color:var(--ink2);margin:6px 0 16px;max-width:900px}
.kp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.k{border:1px solid var(--line);border-radius:12px;padding:14px 16px;position:relative}.k span{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}.k b{display:block;font-size:26px;margin-top:4px;font-variant-numeric:tabular-nums}.k i{position:absolute;right:14px;top:13px;font-style:normal;font-size:12px;font-weight:700}.g{color:#13804f}.r{color:#b03434}.a{color:#be7814}.k small{color:var(--mute);font-size:11.5px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:32px}.bar{display:grid;grid-template-columns:130px 1fr 150px;gap:10px;align-items:center;font-size:13px;padding:5px 0}.bar span{color:var(--ink2)}.bar i{display:block;height:12px;background:var(--soft);border-radius:6px;overflow:hidden}.bar i b{display:block;height:100%;border-radius:6px}.bar em{font-style:normal;font-weight:700;text-align:right;font-variant-numeric:tabular-nums}
ul{margin:0;padding-left:20px}li{margin:7px 0}li::marker{color:var(--teal)}
.sc{overflow-x:auto;border:1px solid var(--line);border-radius:12px}table{border-collapse:collapse;width:100%;font-size:12.5px;font-variant-numeric:tabular-nums}th{background:var(--navy);color:#fff;text-align:left;padding:9px 10px;font-weight:600;white-space:nowrap;font-size:11.5px;letter-spacing:.02em}td{padding:8px 10px;border-bottom:1px solid var(--line)}tbody tr:nth-child(even) td{background:#fafbfd}tbody tr:hover td{background:#f1f4fb}.n{text-align:right;white-space:nowrap}.b{font-weight:600}.m{color:var(--ink2)}tfoot td{font-weight:700;background:#eaeef5;border-top:2px solid var(--navy)}table.rc tr.hd td{background:#eaeef5;font-weight:700}td.nm{min-width:240px;max-width:460px}td.nm b{display:block;font-weight:600;overflow-wrap:anywhere}td.nm small{display:block;color:var(--mute);font-size:11px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:460px}td.t{white-space:nowrap}td.z{color:#a7adb8}th{position:sticky;top:0}
dl{display:grid;grid-template-columns:160px 1fr;gap:10px 20px;margin:0}dt{font-weight:700}dd{margin:0;color:var(--ink2)}
footer{color:var(--mute);font-size:12px;text-align:center;padding:24px}
.cover{background:linear-gradient(135deg,#1e3a8a,#0f1d3d 70%)}nav small{display:block;margin-top:14px;font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:#93c5fd}
.part{max-width:1240px;margin:34px 0 0;font-size:11.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#2563eb;display:flex;align-items:center;gap:12px}.part::after{content:"";flex:1;height:1px;background:#c7d4f2}
.tks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.tk{border-radius:14px;padding:16px 18px;border:1px solid var(--line)}.tk h3{margin:0 0 8px;font-size:12px;letter-spacing:.08em;text-transform:uppercase}.tk ul{padding-left:18px}.tk li{margin:6px 0}
.tk.w{background:#ecfdf3;border-color:#bbe7cd}.tk.w h3{color:#13804f}.tk.x{background:#fff7ed;border-color:#f7d7b0}.tk.x h3{color:#b45309}.tk.n{background:#eff4ff;border-color:#c7d4f2}.tk.n h3{color:#2563eb}
.cap{font-size:12px;color:var(--mute);margin:-6px 0 8px}h2 span{min-width:26px;text-align:center}
@media (max-width:860px){.tks{grid-template-columns:1fr}}@media (max-width:860px){.cover{grid-template-columns:1fr;padding:36px 24px}nav{border:0;padding:0}.kp{grid-template-columns:repeat(2,minmax(0,1fr))}.two{grid-template-columns:1fr}dl{grid-template-columns:1fr}}
@media print{body{background:#fff}.cover{min-height:100vh;break-after:page;-webkit-print-color-adjust:exact;print-color-adjust:exact}section{box-shadow:none;break-inside:auto;padding:12px 0}th,tfoot td,h2 span,.bar i b{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>${cover}<main>${secs.map((s2) => s2.html).join("")}</main><footer>Physique 57 · ${esc(R.title)} · Confidential: for internal use</footer></body></html>`;
  }
  async function runReport(fmtx, state, o, toast) {
    try {
      const dl = root.claude && root.claude.use ? await root.claude.use("downloads") : null;
      if (!dl) { toast("Saving files isn't available in this view."); return; }
      toast("Building the report…");
      const R = buildReport(state, o); R.sec = o.sec;
      if (!R.k.leads && !R.k.spend) { toast("There are no leads or spend for that period and location."); return; }
      const slug = (R.periodLabel.split(":")[1] || "").trim().replace(/[^0-9A-Za-z]+/g, "-").replace(/^-|-$/g, "").toLowerCase(), loc = RLOC[o.loc][0].toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const name = `physique57-ad-report-${loc}-${slug}.${fmtx}`;
      const data = fmtx === "pdf" ? await reportPDF(R, state) : fmtx === "xlsx" ? await reportXLSX(R, state) : reportHTMLDoc(R);
      await dl.save({ filename: name, data });
      toast("Saved the report as " + fmtx.toUpperCase() + ".");
    } catch (e) {
      const code = e && e.code;
      toast(code === "declined" ? "Save cancelled." : code === "rate_limited" ? "A save is already waiting for you to confirm." : "The report didn't finish: " + ((e && e.message) || "unknown error"));
    }
  }

  // ---------- browser ----------
  // Filters live in the address hash, so a filtered view can be bookmarked or shared.
  function readHash() {
    const f = EMPTY_F();
    try {
      const h = typeof location !== "undefined" ? decodeURIComponent(location.hash.slice(1)) : "";
      if (h) { const o = JSON.parse(h); for (const k of Object.keys(f)) if (o[k] != null && typeof o[k] === typeof f[k] && Array.isArray(o[k]) === Array.isArray(f[k])) f[k] = o[k]; }
    } catch (e) { /* ignore a bad hash */ }
    return f;
  }
  function writeHash(f) {
    const d = EMPTY_F(), o = {};
    for (const k of Object.keys(f)) if (JSON.stringify(f[k]) !== JSON.stringify(d[k])) o[k] = f[k];
    try { history.replaceState(null, "", Object.keys(o).length ? "#" + encodeURIComponent(JSON.stringify(o)) : location.pathname + location.search); } catch (e) { /* sandboxed */ }
  }

  function init() {
    const $ = (s) => document.querySelector(s);
    const state = { all: parse(SNAP), f: readHash(), ui: { open: false }, ref: new Date(SNAP.at), live: false, at: new Date(SNAP.at), snap: SNAP, sort: { ads: ["leads", -1], cre: ["leads", -1] }, q: "", minLeads: 1 };
    state.ui.fopen = false;
    const searches = {};
    function draw() {
      const ae = document.activeElement, keepId = ae && ae.id, scroll = {};
      document.querySelectorAll(".cklist").forEach((el) => { scroll[el.id] = el.scrollTop; });
      const h = renderAll(state);
      for (const [k, v] of Object.entries(h)) { const el = document.getElementById("x-" + k); if (el) el.innerHTML = v; }
      document.querySelectorAll("[data-basis]").forEach((b) => b.setAttribute("aria-pressed", String(state.f.base === b.dataset.basis)));
      document.querySelectorAll("[data-active]").forEach((b) => b.setAttribute("aria-pressed", String(!!state.f.active === (b.dataset.active === "1"))));
      document.querySelectorAll("[data-min]").forEach((b) => b.setAttribute("aria-pressed", String(state.minLeads === +b.dataset.min)));
      for (const [key, txt] of Object.entries(searches)) { const inp = document.querySelector(`[data-search="${key}"]`); if (inp) { inp.value = txt; applySearch(key, txt); } }
      document.querySelectorAll(".cklist").forEach((el) => { if (scroll[el.id]) el.scrollTop = scroll[el.id]; });
      if (keepId) { const el = document.getElementById(keepId); if (el && el !== document.activeElement) el.focus(); }
      writeHash(state.f);
      if (state.redrawDd) state.redrawDd();
      const st = $("#status");
      if (st) st.innerHTML = state.live ? `<span class="pulse"></span>Live from Supabase · updated ${state.at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : `Snapshot · ${state.at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`;
    }
    function applySearch(key, txt) { const t = txt.toLowerCase(); document.querySelectorAll(`#ck-${key} .ck`).forEach((el) => { el.hidden = !!t && !el.dataset.txt.includes(t); }); }
    const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : arr.concat([v]));
    const lb = document.getElementById("lb");
    let lbList = [], lbPos = 0, lbBack = null;
    function showLb() { if (!lb || !lbList.length) return; lb.innerHTML = viewerHTML(lbList[lbPos], lbPos, lbList.length); const vd = lb.querySelector(".lb-vid"); if (vd) { vd.addEventListener("error", () => { vd.remove(); const msg = lb.querySelector(".lb-vmsg"); if (msg) msg.hidden = false; }, { once: true }); vd.addEventListener("playing", () => lb.classList.add("lb-playing"), { once: true }); } lb.hidden = false; document.body.classList.add("lb-open"); const x = lb.querySelector(".lb-x"); if (x) x.focus(); }
    function closeLb() { if (!lb) return; lb.hidden = true; lb.classList.remove("lb-playing"); lb.innerHTML = ""; document.body.classList.remove("lb-open"); if (lbBack && lbBack.focus) lbBack.focus(); }
    // Report builder
    const rp = document.getElementById("rp"); const ro = { period: "lw", from: "", to: "", loc: "all", plats: ["M", "G", "O"], sec: { sum: true, recon: true, plat: true, studio: true, stage: true, camp: true, set: false, ad: true, cre: true, leads: false } };
    let dlOk = true; const showRp = () => { if (!rp) return; rp.innerHTML = reportFormHTML(state, ro); rp.hidden = false; document.body.classList.add("dd-open"); if (!dlOk) rp.querySelectorAll(".needs-dl").forEach((b) => { b.hidden = true; }); };
    const closeRp = () => { if (!rp) return; rp.hidden = true; rp.innerHTML = ""; document.body.classList.remove("dd-open"); };
    const rbtn = document.getElementById("genreport"); if (rbtn) rbtn.addEventListener("click", showRp);
    (async () => { let d = null; try { d = root.claude && root.claude.use ? await root.claude.use("downloads") : null; } catch (e) { d = null; } dlOk = !!d; if (!d && rbtn) rbtn.title = "Saving files isn't available in this view"; })();
    if (rp) {
      rp.addEventListener("click", (e) => {
        const t = e.target;
        if (t === rp || t.closest("[data-rpclose]")) { closeRp(); return; }
        const p = t.closest("[data-rper]"); if (p) { ro.period = p.dataset.rper; if (ro.period !== "custom") { ro.from = ""; ro.to = ""; } showRp(); return; }
        const l = t.closest("[data-rloc]"); if (l) { ro.loc = l.dataset.rloc; showRp(); return; }
        const pl = t.closest("[data-rplat]"); if (pl) { const v = pl.dataset.rplat; ro.plats = ro.plats.includes(v) ? (ro.plats.length > 1 ? ro.plats.filter((x) => x !== v) : ro.plats) : ro.plats.concat([v]); showRp(); return; }
        const g = t.closest("[data-rgo]"); if (g) { g.disabled = true; runReport(g.dataset.rgo, state, ro, toast).then(() => { g.disabled = false; }); return; }
      });
      rp.addEventListener("change", (e) => {
        const t = e.target;
        if (t.matches("[data-rsec]")) { ro.sec[t.dataset.rsec] = t.checked; return; }
        if (t.id === "rfrom" || t.id === "rto") { ro.period = "custom"; ro.from = rp.querySelector("#rfrom").value; ro.to = rp.querySelector("#rto").value; showRp(); }
      });
    }
    // Hover previews on creatives
    const hv = document.getElementById("hv"); let hvT = 0, hvKey = null;
    const hideHv = () => { clearTimeout(hvT); hvKey = null; if (hv) { hv.hidden = true; hv.innerHTML = ""; } };
    if (hv && typeof window !== "undefined" && window.matchMedia && window.matchMedia("(hover: hover)").matches) {
      document.addEventListener("mouseover", (e) => {
        const t = e.target.closest && e.target.closest("[data-view]"); if (!t || (lb && !lb.hidden)) return;
        const key = t.dataset.view; if (key === hvKey) return; clearTimeout(hvT);
        hvT = setTimeout(() => {
          const html = hoverHTML(key); if (!html) return; hvKey = key; hv.innerHTML = html; hv.hidden = false;
          const r = t.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, w = hv.offsetWidth, h = hv.offsetHeight;
          let x = r.right + 12; if (x + w > W - 8) x = Math.max(8, r.left - w - 12);
          let y = r.top + r.height / 2 - h / 2; y = Math.max(8, Math.min(H - h - 8, y));
          hv.style.left = x + "px"; hv.style.top = y + "px";
        }, 120);
      });
      document.addEventListener("mouseout", (e) => { const t = e.target.closest && e.target.closest("[data-view]"); if (t && !(e.relatedTarget && t.contains(e.relatedTarget))) hideHv(); });
      document.addEventListener("scroll", hideHv, { passive: true, capture: true });
    }
    // Drill-down drawer and export menus
    const dd = document.getElementById("dd"), toastEl = document.getElementById("toast");
    let ddStack = [], ddBack = null, toastT = 0;
    const toast = (msg) => { if (!toastEl) return; toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 4200); };
    function showDd() { if (!dd || !ddStack.length) return; dd.innerHTML = drillHTML(ddStack[ddStack.length - 1], state).replace('<div class="dd-kind">', ddStack.length > 1 ? '<button class="dd-back" data-ddback="1">‹ Back</button><div class="dd-kind">' : '<div class="dd-kind">'); dd.hidden = false; document.body.classList.add("dd-open"); const x = dd.querySelector(".dd-x"); if (x && !dd.contains(document.activeElement)) x.focus(); dd.querySelector(".dd-card").scrollTop = 0; }
    function closeDd() { if (!dd) return; dd.hidden = true; dd.innerHTML = ""; ddStack = []; document.body.classList.remove("dd-open"); if (ddBack && ddBack.focus) ddBack.focus(); }
    state.redrawDd = () => { if (dd && !dd.hidden && ddStack.length) showDd(); };
    const EXP = { ads: "x-ads", cre: "x-cre", camps: "x-camps", google: "x-google", studios: "x-studios", stages: "x-stages", funnel: "x-funnel", buys: "x-buys", feed: "x-feed" };
    for (const [id, el] of Object.entries(EXP)) {
      const sec = document.getElementById(el); const card = sec && sec.closest(".card"); if (!card || card.querySelector(".exp")) continue;
      card.insertAdjacentHTML("afterbegin", `<details class="exp"><summary aria-label="Export this table">Export</summary><div class="exp-m"><button data-exp="${id}" data-fmt="xlsx" class="needs-dl">Excel (.xlsx)<small>Formatted, with totals and notes</small></button><button data-exp="${id}" data-fmt="pdf" class="needs-dl">PDF<small>Landscape report</small></button><button data-exp="${id}" data-fmt="csv" class="needs-dl">CSV<small>Raw numbers</small></button><button data-exp="${id}" data-fmt="copy">Copy table<small>Paste into Sheets or Excel</small></button></div></details>`);
    }
    (async () => { let d = null; try { d = root.claude && root.claude.use ? await root.claude.use("downloads") : null; } catch (e) { d = null; } if (!d) document.querySelectorAll(".needs-dl").forEach((b) => { b.hidden = true; }); })();
    document.addEventListener("click", (e) => {
      const f = state.f;
      if (cmpEvent(e, state, draw, toast)) return;
      const wb = e.target.closest("[data-wkdel],[data-wkup],[data-wkpre]");
      if (wb) { const u = state.ui, d = u.wkDims.slice(); if (wb.dataset.wkpre) u.wkDims = wb.dataset.wkpre.split(","); else if (wb.dataset.wkdel) { d.splice(+wb.dataset.wkdel, 1); u.wkDims = d; } else { const i = +wb.dataset.wkup; [d[i - 1], d[i]] = [d[i], d[i - 1]]; u.wkDims = d; } draw(); return; }
      const xb = e.target.closest("[data-exp]"); if (xb) { const det = xb.closest("details"); if (det) det.open = false; state.ddList = null; runExport(xb.dataset.exp, xb.dataset.fmt, state, toast); return; }
      if (!e.target.closest(".exp")) document.querySelectorAll("details.exp[open]").forEach((d) => { d.open = false; });
      if (dd && !dd.hidden) {
        if (e.target === dd || e.target.closest("[data-ddclose]")) { closeDd(); return; }
        if (e.target.closest("[data-ddback]")) { ddStack.pop(); showDd(); return; }
        const cur = ddStack[ddStack.length - 1];
        const dm = e.target.closest("[data-ddm]"); if (dm) { ddStack[ddStack.length - 1] = Object.assign({}, cur, { m: dm.dataset.ddm, show: null }); showDd(); return; }
        const ds = e.target.closest("[data-ddshow]"); if (ds) { ddStack[ddStack.length - 1] = Object.assign({}, cur, { show: ds.dataset.ddshow }); showDd(); return; }
        const dx = e.target.closest("[data-ddexport]"); if (dx) { const sub = ddSubset(cur, filterLeads(state.all, cur.d === "ms" ? Object.assign({}, state.f, { base: "all" }) : state.f, state.ref)), fo = cur.show || (["trials", "trate", "cpt"].includes(cur.m) ? "trials" : ["conv", "crate", "rev", "cac", "roas"].includes(cur.m) ? "conv" : "all"); state.ddList = fo === "trials" ? sub.filter((l) => l.trial) : fo === "conv" ? sub.filter((l) => l.conv) : sub; runExport("leads", dx.dataset.ddexport, state, toast).then(() => { state.ddList = null; }); return; }
        const da = e.target.closest("[data-ddapply]"); if (da) { ddApply(cur, state); closeDd(); draw(); const t = document.getElementById("x-kpis"); if (t && t.scrollIntoView) t.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
        const dg = e.target.closest("[data-ddgo]"); if (dg) { ddStack.push(JSON.parse(dg.dataset.ddgo)); showDd(); return; }
      }
      if (e.target.closest("tr.grp[data-gt]") && !e.target.closest("td[data-m]")) { if (gridEvent(e, state, () => draw())) return; }
      const de = e.target.closest("[data-dd]");
      if (de && !e.target.closest("[data-view],a,th,button:not(.dd-k)") && !(de.matches("tr.c") && !e.target.closest("td[data-m]"))) {
        let spec; try { spec = JSON.parse(de.dataset.dd); } catch (err) { spec = null; }
        if (spec) { const td = e.target.closest("td[data-m]"); if (td && de.contains(td)) spec.m = td.dataset.m; if (dd && !dd.hidden && dd.contains(de)) ddStack.push(spec); else { ddBack = de; ddStack = [spec]; } showDd(); return; }
      }
      const vb = e.target.closest("[data-view]"); if (vb) { hideHv(); const scope = vb.closest("table") || document; lbList = [...new Set([...scope.querySelectorAll("[data-view]")].map((x) => x.dataset.view))]; lbPos = Math.max(0, lbList.indexOf(vb.dataset.view)); lbBack = vb; showLb(); return; }
      const lbb = e.target.closest("[data-lb]"); if (lbb) { const a = lbb.dataset.lb; if (a === "close") closeLb(); else { lbPos = (lbPos + (a === "next" ? 1 : -1) + lbList.length) % lbList.length; showLb(); } return; }
      if (lb && e.target === lb) { closeLb(); return; }
      const b = e.target.closest("[data-f]"); if (b) { f[b.dataset.f] = b.dataset.v; if (b.dataset.f === "period") { f.from = ""; f.to = ""; } draw(); return; }
      const mu = e.target.closest("[data-multi]"); if (mu) { f[mu.dataset.multi] = toggle(f[mu.dataset.multi], mu.dataset.v); draw(); return; }
      const on = e.target.closest("[data-one]"); if (on) { f[on.dataset.one] = on.dataset.v; draw(); return; }
      const cl = e.target.closest("[data-clear]"); if (cl) { f[cl.dataset.clear] = []; draw(); return; }
      const un = e.target.closest("[data-unset]"); if (un) { const k = un.dataset.unset, d = EMPTY_F(); if (Array.isArray(f[k])) f[k] = f[k].filter((x) => x !== un.dataset.v); else { f[k] = d[k]; if (k === "period") { f.from = ""; f.to = ""; } } draw(); return; }
      if (e.target.closest("#freset")) { state.f = EMPTY_F(); for (const k of Object.keys(searches)) delete searches[k]; draw(); return; }
      if (e.target.closest("#ftoggle")) { state.ui.fopen = !state.ui.fopen; draw(); return; }
      if (gridEvent(e, state, () => draw())) return;
      if (e.target.closest("#fmore")) { state.ui.open = !state.ui.open; draw(); return; }
      const c = e.target.closest("tr.c"); if (c) { const tb = c.parentElement; tb.dataset.open = tb.dataset.open === "1" ? "0" : "1"; return; }
      const th = e.target.closest("th[data-sort]"); if (th) { const t = th.dataset.t, k = th.dataset.sort, cur = state.sort[t]; state.sort[t] = [k, cur[0] === k ? -cur[1] : (k === "name" ? 1 : -1)]; draw(); return; }
      const bs = e.target.closest("[data-basis]"); if (bs) { state.f.base = bs.dataset.basis; draw(); return; }
      const av = e.target.closest("[data-active]"); if (av) { state.f.active = av.dataset.active === "1"; draw(); return; }
      const wk = e.target.closest("[data-wk]"); if (wk) { state.ui.wk = +wk.dataset.wk; draw(); return; }
      const ml = e.target.closest("[data-min]"); if (ml) { state.minLeads = +ml.dataset.min; draw(); }
    });
    document.addEventListener("change", (e) => {
      const t = e.target, f = state.f;
      if (cmpEvent(e, state, draw, toast)) return;
      if (gridChange(e, state, () => draw())) return;
      if (t.matches("[data-list]")) { const k = t.dataset.list; f[k] = t.checked ? f[k].concat([t.value]) : f[k].filter((x) => x !== t.value); if (k === "camps" && !t.checked) { const keep = new Set(state.all.filter((l) => f.camps.includes(l.campKey)).map((l) => l.setKey)); if (f.camps.length) f.sets = f.sets.filter((x) => keep.has(x)); } draw(); return; }
      if (t.id === "ffrom" || t.id === "fto") { const fr = $("#ffrom").value, to = $("#fto").value; f.period = "custom"; f.from = fr; f.to = to; draw(); return; }
      if (t.matches("[data-num]")) { const v = t.value.trim(); f[t.dataset.num] = v === "" || isNaN(+v) || +v < 0 ? "" : String(+v); draw(); return; }
      if (t.id === "fq") { f.q = t.value.trim(); draw(); return; }
      if (t.id === "wkadd") { if (t.value) state.ui.wkDims = state.ui.wkDims.concat([t.value]); draw(); return; }
      if (t.id === "wkhide") { state.ui.wkHide = t.checked; draw(); return; }
    });
    document.addEventListener("input", (e) => {
      if (e.target.id === "wkq") { state.ui.wkQ = e.target.value; document.getElementById("x-weekly").innerHTML = weeklyHTML(state); return; }
      if (e.target.id === "adq") { state.q = e.target.value; const h = renderAll(state); document.getElementById("x-ads").innerHTML = h.ads; document.getElementById("x-cre").innerHTML = h.cre; return; }
      if (e.target.matches("[data-search]")) { searches[e.target.dataset.search] = e.target.value; applySearch(e.target.dataset.search, e.target.value); }
    });
    document.addEventListener("keydown", (e) => {
      if (dd && !dd.hidden && e.key === "Escape") { closeDd(); return; }
      if (rp && !rp.hidden && e.key === "Escape") { closeRp(); return; }
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".ddk")) { e.preventDefault(); e.target.click(); return; }
      if (lb && !lb.hidden) { if (e.key === "Escape") { closeLb(); return; } if (e.key === "ArrowRight" || e.key === "ArrowLeft") { lbPos = (lbPos + (e.key === "ArrowRight" ? 1 : -1) + lbList.length) % lbList.length; showLb(); return; } }
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("tr.c")) { e.preventDefault(); e.target.click(); }
      if (e.key === "Enter" && e.target.id === "fq") { state.f.q = e.target.value.trim(); draw(); }
    });
    if (typeof window !== "undefined") window.addEventListener("hashchange", () => { const nf = readHash(); if (JSON.stringify(nf) !== JSON.stringify(state.f)) { state.f = nf; draw(); } });
    draw();
    goLive(state, draw);
  }

  function extract(x, depth = 0) {
    if (depth > 12 || x == null) return null;
    if (typeof x === "string") {
      try { const r = extract(JSON.parse(x), depth + 1); if (r) return r; } catch (e) { /* not plain JSON, look for the data block */ }
      const m = x.match(/<untrusted-data-[\w-]+>\s*([\[{][\s\S]*?)\s*<\/untrusted-data-[\w-]+>/);
      if (!m) return null;
      try { return extract(JSON.parse(m[1]), depth + 1); } catch (e) { return null; }
    }
    if (Array.isArray(x)) { for (const v of x) { const r = extract(v, depth + 1); if (r) return r; } return null; }
    if (typeof x === "object") { if (typeof x.r === "string" && Array.isArray(x.u)) return x; for (const v of Object.values(x)) { const r = extract(v, depth + 1); if (r) return r; } }
    return null;
  }

  async function goLive(state, draw) {
    const st = document.getElementById("status");
    let mcp = null;
    try { mcp = root.claude && root.claude.use ? await root.claude.use("mcp") : null; } catch (e) { mcp = null; }
    if (!mcp) return;
    const apply = (payload) => {
      const j = extract(payload);
      if (!j) { if (st) st.textContent = "Live data came back in an unexpected shape; showing the snapshot"; return; }
      state.all = parse(j); state.snap = j; state.live = true; state.at = j.at ? new Date(j.at) : new Date(); state.ref = new Date(); draw();
    };
    const input = { project_id: PROJECT_ID, query: LIVE_SQL };
    try {
      mcp.watchTool("Supabase", "execute_sql", input, (ev) => {
        if (ev.type === "data") apply(ev.result && ev.result.payload !== undefined ? ev.result.payload : ev.result);
        else if (ev.type === "error" && st && !state.live) st.textContent = "Snapshot · live data unavailable (" + (ev.error && ev.error.code ? ev.error.code : "connector error") + ")";
      }, { refetchInterval: 120000 });
    } catch (e) { if (st) st.textContent = "Snapshot · live data unavailable"; }
    const btn = document.getElementById("refresh");
    if (btn) { btn.hidden = false; btn.onclick = async () => { btn.disabled = true; try { const r = await mcp.callTool("Supabase", "execute_sql", input); apply(r && r.payload !== undefined ? r.payload : r); } catch (e) { if (st) st.textContent = "Refresh failed, try again"; } btn.disabled = false; }; }
  }

  root.P57 = { buildReport, reportPDF, reportXLSX, reportHTMLDoc, hoverHTML, gridHTML, parse, renderAll, LIVE_SQL, EMPTY_F, extract, viewerHTML, drillHTML, tableModel, csvOf, xlsxOf, pdfOf, ddSubset, totalsRow, ddApply };
  if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init(); }
})(typeof window !== "undefined" ? window : globalThis);
