/* ------------------------------------------------------------------
   Live data from the ATR DBMS Google Sheets.

   READ ONLY. This page only reads summary figures (counts and totals)
   with Google's public "gviz" query link. It never writes, edits or
   deletes anything in any sheet, and it does not download names,
   phone numbers, photos or exact locations: every query asks Google
   for totals only.

   The figures refresh on page load, every REFRESH_MIN minutes while
   the page is open, and when "Refresh" is pressed.

   To change a source, edit SOURCES below. Columns are found by their
   header names, so moving columns in a sheet does not break this.
------------------------------------------------------------------- */
(function () {
  const REFRESH_MIN = 5;

  // Optional: link of the read-only summary web app (apps-script/PublicSummary.gs).
  // It gives totals for the two staff-only modules (Tiger Monitoring, Staff details)
  // whose sheets are private. Leave "" and those cards show the published figures.
  const SUMMARY_URL = "";

  const SOURCES = {
    water:   { id: "1iV5L_I9GhqzINmQOFl_37LfdYpGsT3vhjuel3HTDeQE", gid: "1668714985" },
    campsMaster: { id: "1sFS9bRkFnqrS4IPnY9_iSrOwjoUwXeNBJxYrRMW4dCU", sheet: "Bcampdtls" },
    campsDpr:    { id: "1sFS9bRkFnqrS4IPnY9_iSrOwjoUwXeNBJxYrRMW4dCU", sheet: "BcampsDPR" },
    fire:    { id: "1xysK5-JTRzk79tnnEoYGSjugDB-YZk6U9gplzpysUC0", gid: "1317553652" },
    civil:   { id: "1zQYDFJ8cJNiZhuKysX9rHrJRUg--cde7or3h9hllRSQ", sheet: "works" },
    rofr:    { id: "13Km-9I035ix5Un9ob4tsLFg52CK0aGBa3WBLR8JQ96k", sheet: "ROFR" },
    patrol:  { id: "1TYnTFCx0BiQYlaupeiTu2tK5TpNIPA4FTTgSgzCbVHA", gid: "0" },
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v) => { const n = parseFloat(String(v).replace(/,/g, "")); return isFinite(n) ? n : 0; };
  const fmt = (n, d = 0) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  function parseCSV(t) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
      else f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  // GET a gviz query result as CSV rows (first row = labels). Read-only.
  async function gq(src, tq) {
    const where = src.gid != null ? "gid=" + src.gid : "sheet=" + encodeURIComponent(src.sheet);
    const url = `https://docs.google.com/spreadsheets/d/${src.id}/gviz/tq?tqx=out:csv&headers=1&${where}&tq=${encodeURIComponent(tq)}&_=${Date.now()}`;
    const r = await fetch(url, { method: "GET", cache: "no-store", credentials: "omit" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const txt = await r.text();
    if (/^\s*</.test(txt)) throw new Error("sheet not shared");
    return parseCSV(txt);
  }

  const letter = (i) => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

  // Find column letters by header name.
  async function cols(src, want) {
    if (!src._head) src._head = (await gq(src, "limit 0"))[0] || [];
    const head = src._head.map(norm), out = {};
    for (const k in want) {
      const i = head.findIndex((h) => want[k].some((a) => h === norm(a)));
      if (i < 0) throw new Error("column not found: " + want[k][0]);
      out[k] = letter(i);
    }
    return out;
  }
  const body = (rows) => rows.slice(1).filter((r) => r.some((c) => c !== ""));
  const groups = (rows) => body(rows).filter((r) => r[0] !== "").map((r) => [r[0], num(r[1]), num(r[2])]);

  // ---------- rendering ----------
  function card(key, o) {
    const el = $("live-" + key); if (!el) return;
    el.classList.remove("loading", "err");
    el.querySelector(".lv-big").textContent = o.big;
    el.querySelector(".lv-lbl").textContent = o.label;
    el.querySelector(".lv-list").innerHTML = (o.lines || []).map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join("");
    const st = el.querySelector(".lv-src");
    st.textContent = o.src || "Live from Google Sheet";
    st.className = "lv-src" + (o.static ? " static" : "");
  }
  function fail(key, e) {
    const el = $("live-" + key); if (!el) return;
    el.classList.remove("loading"); el.classList.add("err");
    if (el.querySelector(".lv-big").textContent === "…") el.querySelector(".lv-big").textContent = "–";
    el.querySelector(".lv-src").textContent = "Could not reach the sheet. Showing last figures.";
    console.warn("[ATR live]", key, e);
  }
  const top = (g, n = 3) => g.slice().sort((a, b) => b[1] - a[1]).slice(0, n);

  // ---------- modules ----------
  const jobs = {
    async water() {
      const s = SOURCES.water, c = await cols(s, { id: ["ID_No"], type: ["STRUCTURE"], cond: ["Condition"] });
      const [tot, byType, byCond] = await Promise.all([
        gq(s, `select count(${c.id})`),
        gq(s, `select ${c.type}, count(${c.id}) where ${c.type} is not null group by ${c.type}`),
        gq(s, `select ${c.cond}, count(${c.id}) where ${c.cond} is not null group by ${c.cond}`),
      ]);
      const n = num(body(tot)[0]?.[0]);
      card("water", { big: fmt(n), label: "water structures mapped",
        lines: top(groups(byType)).map((g) => [g[0], fmt(g[1])]).concat(top(groups(byCond), 2).map((g) => ["Condition: " + g[0], fmt(g[1])])) });
    },
    async camps() {
      const m = SOURCES.campsMaster, d = SOURCES.campsDpr;
      const cm = await cols(m, { name: ["Basecamp_name", "Basecamp name", "Basecamp"] });
      const cd = await cols(d, { id: ["ID_No"], date: ["Picture_date", "Date"] });
      const [camps, reps, last] = await Promise.all([
        gq(m, `select count(${cm.name})`),
        gq(d, `select count(${cd.id})`),
        gq(d, `select ${cd.date} where ${cd.date} is not null order by ${cd.id} desc limit 1`),
      ]);
      card("camps", { big: fmt(num(body(camps)[0]?.[0])), label: "base camps in the reserve",
        lines: [["Daily photo reports", fmt(num(body(reps)[0]?.[0]))], ["Latest report", body(last)[0]?.[0] || "–"]] });
    },
    async fire() {
      const s = SOURCES.fire, c = await cols(s, { yr: ["Year"], id: ["Fire ID"], occ: ["Fire Occured", "Fire Occurred"], area: ["Area Burnt in Ha", "Area Burnt"] });
      const g = groups(await gq(s, `select ${c.yr}, count(${c.id}), sum(${c.area}) where ${c.occ} = 'Yes' group by ${c.yr} order by ${c.yr} desc`));
      if (!g.length) throw new Error("no rows");
      const [cur] = g;
      card("fire", { big: fmt(cur[1]), label: `fire incidents attended, ${cur[0]} season`,
        lines: [["Area burnt, " + cur[0], fmt(cur[2], 1) + " ha"]].concat(g.slice(1, 4).map((x) => [x[0] + " season", fmt(x[1]) + " fires · " + fmt(x[2], 0) + " ha"])) });
    },
    async civil() {
      const s = SOURCES.civil, c = await cols(s, { id: ["ID_No"], type: ["STRUCTURE"], scheme: ["Scheme"] });
      const [tot, byType, byScheme] = await Promise.all([
        gq(s, `select count(${c.id})`),
        gq(s, `select ${c.type}, count(${c.id}) where ${c.type} is not null group by ${c.type}`),
        gq(s, `select ${c.scheme}, count(${c.id}) where ${c.scheme} is not null group by ${c.scheme}`),
      ]);
      const sch = groups(byScheme);
      card("civil", { big: fmt(num(body(tot)[0]?.[0])), label: "civil works recorded",
        lines: top(groups(byType)).map((g) => [g[0], fmt(g[1])]).concat(sch.length ? [["Schemes", fmt(sch.length)]] : []) });
    },
    async rofr() {
      const s = SOURCES.rofr, c = await cols(s, { id: ["ROFR_ID"], area: ["Area_acres", "Area"], hab: ["Habitation", "Village"], mandal: ["Mandal"] });
      const [tot, hab, man] = await Promise.all([
        gq(s, `select count(${c.id}), sum(${c.area})`),
        gq(s, `select ${c.hab}, count(${c.id}) where ${c.hab} is not null group by ${c.hab}`),
        gq(s, `select ${c.mandal}, count(${c.id}) where ${c.mandal} is not null group by ${c.mandal}`),
      ]);
      const t = body(tot)[0] || [];
      card("rofr", { big: fmt(num(t[0])), label: "forest rights titles (RoFR)",
        lines: [["Land under titles", fmt(num(t[1]), 1) + " acres"], ["Habitations", fmt(groups(hab).length)], ["Mandals", fmt(groups(man).length)]] });
    },
    async patrol() {
      const s = SOURCES.patrol, c = await cols(s, { id: ["Patrol Id", "Patrol ID"], km: ["Patrol Distance"], beat: ["Beat"] });
      const [tot, beats] = await Promise.all([
        gq(s, `select count(${c.id}), sum(${c.km})`),
        gq(s, `select ${c.beat}, count(${c.id}) where ${c.beat} is not null group by ${c.beat}`),
      ]);
      const t = body(tot)[0] || [];
      card("patrol", { big: fmt(num(t[0])), label: "foot patrols logged (M-STrIPES)",
        lines: [["Distance patrolled", fmt(num(t[1]), 0) + " km"], ["Beats covered", fmt(groups(beats).length)]] });
    },
    async protected() {
      // Tiger Monitoring and Staff details sheets are private; only totals from the
      // optional read-only summary service are shown, never records.
      if (!SUMMARY_URL) return;
      const r = await fetch(SUMMARY_URL + (SUMMARY_URL.includes("?") ? "&" : "?") + "_=" + Date.now(), { method: "GET", cache: "no-store", credentials: "omit" });
      const j = await r.json();
      if (j.tiger) card("tiger", { big: fmt(j.tiger.individuals), label: "individual tigers identified on camera traps",
        lines: [["Camera-trap records", fmt(j.tiger.records)]].concat(j.tiger.latest ? [["Latest record", j.tiger.latest]] : []) });
      if (j.staff) card("staff", { big: fmt(j.staff.total), label: "staff on the ATR rolls",
        lines: (j.staff.byDesignation || []).slice(0, 3).map((g) => [g[0], fmt(g[1])]) });
    },
  };

  let busy = false, lastRun = 0;
  async function refresh() {
    if (busy) return; busy = true; lastRun = Date.now();
    const btn = $("liveRefresh"); if (btn) btn.disabled = true;
    document.querySelectorAll(".lv-card").forEach((c) => c.classList.add("loading"));
    await Promise.all(Object.entries(jobs).map(([k, f]) => f().catch((e) => fail(k, e))));
    document.querySelectorAll(".lv-card.loading").forEach((c) => c.classList.remove("loading"));
    const t = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
    const d = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
    if ($("liveAsof")) $("liveAsof").textContent = `Updated ${d}, ${t} IST · refreshes every ${REFRESH_MIN} min`;
    if (btn) btn.disabled = false;
    busy = false;
  }

  if ($("liveRefresh")) $("liveRefresh").addEventListener("click", refresh);
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MIN * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastRun > 60000) refresh(); });
})();
