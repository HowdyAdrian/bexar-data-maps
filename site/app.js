// Bexar Data Maps: map, filters, search and parcel card.
// Data: BCAD parcels (via City of San Antonio) and BCAD values (via Bexar County).
(() => {
  const CFG = window.BDM_CONFIG;

  // ---- Property type groups (from BCAD state property type codes) ----
  const TYPES = [
    { key: "sf",   label: "Single-family",        color: "#F2C14E" },
    { key: "mf",   label: "Multifamily",          color: "#F08A24" },
    { key: "com",  label: "Commercial",           color: "#E5484D" },
    { key: "ind",  label: "Industrial",           color: "#8E6CEF" },
    { key: "vac",  label: "Vacant lot",           color: "#9AA4B2" },
    { key: "ag",   label: "Rural / agricultural", color: "#5BB974" },
    { key: "ex",   label: "Exempt",               color: "#00B4D8" },
    { key: "util", label: "Utilities",            color: "#6B7280" },
    { key: "oth",  label: "Other",                color: "#C9B79C" },
  ];
  const TYPE = Object.fromEntries(TYPES.map(t => [t.key, t]));

  // ---- Land value per acre classes (breaks set from the 2026 countywide spread) ----
  const PPA = [
    { min: 0,       label: "Under $100K",     color: "#46337E" },
    { min: 100000,  label: "$100K – $200K",   color: "#365C8D" },
    { min: 200000,  label: "$200K – $300K",   color: "#277F8E" },
    { min: 300000,  label: "$300K – $400K",   color: "#1FA187" },
    { min: 400000,  label: "$400K – $500K",   color: "#4AC16D" },
    { min: 500000,  label: "$500K – $750K",   color: "#9FDA3A" },
    { min: 750000,  label: "$750K – $1.5M",   color: "#D8E219" },
    { min: 1500000, label: "$1.5M and up",    color: "#FDE725" },
  ];
  const PPA_NONE = "#5C6370";
  const ppaExpr = ["/", ["to-number", ["get", "lv"], 0], ["max", ["to-number", ["get", "ac"], 0], 0.000001]];
  const ppaColor = ["case",
    ["any", ["!", ["has", "lv"]], ["<=", ["to-number", ["get", "lv"], 0], 0], ["<=", ["to-number", ["get", "ac"], 0], 0]], PPA_NONE,
    ["step", ppaExpr, PPA[0].color, ...PPA.slice(1).flatMap(c => [c.min, c.color])]];
  const typeColor = ["match", ["get", "c"], ...TYPES.flatMap(t => [t.key, t.color]), "#C9B79C"];
  // ---- Value by year and value growth (Version 2, Batch 4) ----
  // Each parcel carries its total appraised value in earlier years as h98 ... h17 (2026 is tv).
  const HYEARS = [1998, 2002, 2003, 2007, 2008, 2012, 2017];
  const hKey = y => y === CFG.dataYear ? "tv" : "h" + String(y).slice(2);
  // CPI-U, U.S. city average, all items (1982-84=100), BLS annual averages.
  // 2026 = average of Jan-Nov 2026 (December not yet published when this was built).
  const CPI = { 1998: 163.0, 2002: 179.9, 2003: 184.0, 2007: 207.342, 2008: 215.303, 2012: 229.594, 2017: 245.12,
                2026: (325.252 + 326.785 + 330.213 + 333.02 + 335.123 + 333.952 + 333.918 + 334.98 + 336.94 + 337.511 + 336.04) / 11 };
  const toToday = y => state.real ? CPI[CFG.dataYear] / CPI[y] : 1;
  const VAL = [
    { min: 0,       label: "Under $50K",      color: "#46337E" },
    { min: 50000,   label: "$50K – $100K",    color: "#365C8D" },
    { min: 100000,  label: "$100K – $200K",   color: "#277F8E" },
    { min: 200000,  label: "$200K – $300K",   color: "#1FA187" },
    { min: 300000,  label: "$300K – $500K",   color: "#4AC16D" },
    { min: 500000,  label: "$500K – $1M",     color: "#9FDA3A" },
    { min: 1000000, label: "$1M – $5M",       color: "#D8E219" },
    { min: 5000000, label: "$5M and up",      color: "#FDE725" },
  ];
  // Growth classes: total % change in total appraised value from the "Growth since" year to today.
  // The bands adjust to the starting year (and to the inflation option) so each view shows the spread:
  // ten growth bands: the first seven each hold about an eighth of growing parcels; the top eighth is split
  // into three (about 6%, 4% and the top 2.5%) so the fastest growers are told apart. Set from the 2026 data.
  const GROWTH_BANDS = {
    1998: { nominal: [175, 225, 250, 275, 325, 400, 750, 2100, 4000], real: [40, 60, 70, 80, 110, 150, 325, 950, 2000] },
    2002: { nominal: [140, 175, 200, 225, 250, 275, 500, 1300, 2500], real: [30, 45, 60, 70, 80, 110, 225, 650, 1300] },
    2003: { nominal: [130, 150, 175, 200, 225, 250, 450, 1100, 2300], real: [30, 40, 50, 60, 70, 100, 200, 600, 1200] },
    2007: { nominal: [80, 100, 110, 120, 140, 175, 325, 850, 1500], real: [16, 25, 35, 40, 50, 70, 175, 550, 950] },
    2008: { nominal: [70, 90, 100, 110, 130, 150, 275, 800, 1500], real: [16, 25, 35, 40, 50, 70, 150, 500, 1000] },
    2012: { nominal: [80, 100, 120, 130, 150, 175, 275, 500, 1400], real: [25, 40, 50, 60, 80, 100, 175, 325, 950] },
    2017: { nominal: [40, 50, 60, 70, 80, 90, 150, 250, 850], real: [8, 14, 20, 25, 35, 45, 90, 175, 600] },
  };
  // Heat scale: more growth = deeper, hotter color, on every map style. Decline = violet.
  const GROWTH_COLORS = ["#8E7CC3", "#FFF4B8", "#FEE391", "#FEC96B", "#FDAA4E", "#F98A3E", "#EF6A35", "#DB4B33", "#BE3234", "#9A2035", "#6E1033"];
  const growthBands = () => GROWTH_BANDS[state.since][state.real ? "real" : "nominal"];
  const pct = n => "+" + n.toLocaleString() + "%";
  function growthLabels() {
    const b = growthBands(), edges = [0, ...b];
    return ["Lost value", ...edges.map((lo, i) => i < b.length ? `${pct(lo)} to ${pct(b[i])}` : `More than ${pct(lo)}`)];
  }
  const NODATA = "#5C6370";
  function yearExpr(y) {
    const v = ["*", ["to-number", ["get", hKey(y)], 0], toToday(y)];
    return ["case", ["<=", ["to-number", ["get", hKey(y)], 0], 0], NODATA,
            ["step", v, VAL[0].color, ...VAL.slice(1).flatMap(c => [c.min, c.color])]];
  }
  function growthExpr(since) {
    const start = ["*", ["to-number", ["get", hKey(since)], 0], toToday(since)];
    const now = ["to-number", ["get", "tv"], 0];
    const change = ["-", ["/", now, ["max", start, 1]], 1];            // 0.5 = +50%
    const b = growthBands();
    return ["case", ["any", ["<=", ["to-number", ["get", hKey(since)], 0], 0], ["<=", now, 0]], NODATA,
            ["step", change, GROWTH_COLORS[0], 0, GROWTH_COLORS[1], ...b.flatMap((v, i) => [v / 100, GROWTH_COLORS[i + 2]])]];
  }
  function colorExpr() {
    if (state.color === "ppa") return ppaColor;
    if (state.color === "year") return yearExpr(state.year);
    if (state.color === "growth") return growthExpr(state.since);
    return typeColor;
  }
  const perAcre = p => { const lv = num(p.lv), ac = num(p.ac); return lv > 0 && ac > 0 ? lv / ac : null; };

  // ---- Map backgrounds ----
  const BASEMAPS = {
    light: "https://tiles.openfreemap.org/styles/positron",
    dark: "https://tiles.openfreemap.org/styles/dark",
    satellite: {
      version: 8,
      glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
      sources: {
        usgs: {
          type: "raster", tileSize: 256, maxzoom: 16,
          tiles: ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"],
          attribution: "Imagery: USGS The National Map / USDA NAIP",
        },
      },
      layers: [{ id: "usgs", type: "raster", source: "usgs" }],
    },
  };

  const DATA_ATTRIBUTION = "Parcels: Bexar Appraisal District (via City of San Antonio and Bexar County)";
  const $ = id => document.getElementById(id);
  const money = v => v == null ? "–" : "$" + Math.round(v).toLocaleString();
  const num = v => v == null || v === "" ? null : Number(v);

  // ---- State ----
  const params = new URLSearchParams(location.search);
  const state = { zip: null, base: "dark", types: new Set(TYPES.map(t => t.key)), selected: null,
                  color: ["ppa", "year", "growth"].includes(params.get("color")) ? params.get("color") : "type",
                  year: +params.get("yr") || 2026, since: +params.get("since") || 1998, real: params.get("real") === "1" };
  if (![...HYEARS, CFG.dataYear].includes(state.year)) state.year = CFG.dataYear;
  if (!HYEARS.includes(state.since)) state.since = 1998;

  // ---- Map ----
  if (window.pmtiles && CFG.tilesUrl) {
    const protocol = new pmtiles.Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);
  }
  const map = new maplibregl.Map({
    container: "map",
    style: BASEMAPS.dark,
    center: [-98.49, 29.43], zoom: 11, minZoom: 9, maxZoom: 19,
    hash: true,
    attributionControl: { compact: true },
  });
  // If a background map can't load (offline, blocked network), fall back to a plain
  // background so the parcels still show.
  const plain = () => ({ version: 8, sources: {}, layers: [{ id: "bg", type: "background",
    paint: { "background-color": state.base === "light" ? "#E9ECEF" : "#0E1116" } }] });
  let stylePending = true;   // true while a background map is loading
  map.on("error", e => {
    if (stylePending) {
      stylePending = false;
      console.warn("Background map unavailable; using a plain background.", e.error);
      map.setStyle(plain(), { diff: false });
    }
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  map.addControl(new maplibregl.GeolocateControl({}), "bottom-right");

  function parcelSource() {
    if (CFG.geojson) return { type: "geojson", data: CFG.geojson, promoteId: "id", attribution: DATA_ATTRIBUTION };
    return { type: "vector", url: "pmtiles://" + CFG.tilesUrl, promoteId: "id", attribution: DATA_ATTRIBUTION };
  }
  const layerSource = CFG.geojson ? {} : { "source-layer": "parcels" };

  function addParcelLayers() {
    if (map.getSource("parcels")) return;
    map.addSource("parcels", parcelSource());
    const fillOpacity = state.base === "satellite" ? 0.38 : state.base === "dark" ? 0.62 : 0.58;
    const lineColor = state.base === "light" ? "rgba(9,9,9,0.28)" : "rgba(255,255,255,0.35)";
    map.addLayer({
      id: "parcels-fill", type: "fill", source: "parcels", ...layerSource,
      paint: {
        "fill-color": colorExpr(),
        "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], Math.min(fillOpacity + 0.25, 0.95), fillOpacity],
      },
    });
    map.addLayer({
      id: "parcels-line", type: "line", source: "parcels", ...layerSource, minzoom: 13,
      paint: { "line-color": lineColor, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.2, 17, 0.9] },
    });
    map.addLayer({
      id: "parcels-selected", type: "line", source: "parcels", ...layerSource,
      filter: ["==", ["to-string", ["get", "id"]], state.selected ? String(state.selected) : "__none__"],
      paint: { "line-color": "#00B4D8", "line-width": 3 },
    });
    applyFilters();
  }
  map.on("style.load", () => {
    stylePending = false;
    if (!CFG.geojson && !CFG.tilesUrl) {
      $("inview").innerHTML = "The parcel layer is not connected yet: set tilesUrl in config.js.";
      return;
    }
    addParcelLayers();
  });

  function setBase(base) {
    state.base = base;
    renderHistLegend();
    document.body.dataset.theme = base === "light" ? "light" : "dark";
    document.querySelectorAll(".basemaps button").forEach(b => b.classList.toggle("on", b.dataset.base === base));
    stylePending = true;
    map.setStyle(BASEMAPS[base], { diff: false });
  }
  document.querySelectorAll(".basemaps button").forEach(b => b.onclick = () => setBase(b.dataset.base));

  // ---- Color mode ----
  function setColor(mode) {
    if (mode) state.color = mode;
    mode = state.color;
    document.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", b.dataset.color === mode));
    $("ppa-legend").hidden = mode !== "ppa";
    $("hist-controls").hidden = !(mode === "year" || mode === "growth");
    $("year-pick").hidden = mode !== "year";
    $("since-pick").hidden = mode !== "growth";
    document.querySelectorAll("#year-pick button").forEach(b => b.classList.toggle("on", +b.dataset.y === state.year));
    $("since").value = state.since;
    $("real").checked = state.real;
    renderHistLegend();
    if (map.getLayer("parcels-fill")) map.setPaintProperty("parcels-fill", "fill-color", colorExpr());
    setParam("color", mode === "type" ? null : mode);
    setParam("yr", mode === "year" && state.year !== CFG.dataYear ? state.year : null);
    setParam("since", mode === "growth" ? state.since : null);
    setParam("real", (mode === "year" || mode === "growth") && state.real ? 1 : null);
  }
  function renderHistLegend() {
    const box = $("hist-legend"), sw = (c, t) => `<div class="row"><span class="sw" style="background:${c}"></span>${t}</div>`;
    const dollars = state.real ? `${CFG.dataYear} dollars (adjusted for inflation with the U.S. CPI)` : "each year's own dollars (not adjusted for inflation)";
    if (state.color === "year") {
      box.innerHTML = VAL.map(c => sw(c.color, c.label)).join("") + sw(NODATA, `No record or no value reported in ${state.year}`)
        + `<div class="note">Total appraised value in ${state.year}, in ${dollars}. Today's parcel shapes are used for every year.</div>`;
    } else if (state.color === "growth") {
      const labels = growthLabels();
      box.innerHTML = labels.map((t, i) => sw(GROWTH_COLORS[i], t)).slice().reverse().join("") + sw(NODATA, `No value in ${state.since} or ${CFG.dataYear}`)
        + `<div class="note">Total change in appraised value from ${state.since} to ${CFG.dataYear}, in ${dollars}.
           Bands adjust to the starting year. The lower seven each hold about an eighth of growing parcels; the top three split out the fastest growers (top 2.5% in the darkest band).
           Big jumps usually mean a building was added to vacant land. Exempt values can be placeholders.</div>`;
    }
  }
  $("year-pick").innerHTML = [...HYEARS, CFG.dataYear].map(y => `<button data-y="${y}">${y}</button>`).join("");
  document.querySelectorAll("#year-pick button").forEach(b => b.onclick = () => { state.year = +b.dataset.y; setColor(); });
  $("since").innerHTML = HYEARS.map(y => `<option value="${y}">${y}</option>`).join("");
  $("since").onchange = e => { state.since = +e.target.value; setColor(); };
  $("real").onchange = e => { state.real = e.target.checked; setColor(); };
  $("ppa-legend").innerHTML = PPA.map(c => `<div class="row"><span class="sw" style="background:${c.color}"></span>${c.label}</div>`).join("")
    + `<div class="row"><span class="sw" style="background:${PPA_NONE}"></span>No land value or acreage</div>`
    + `<div class="note">BCAD ${CFG.dataYear} land value divided by acres. Small lots show high per-acre values.</div>`;
  document.querySelectorAll(".seg button").forEach(b => b.onclick = () => setColor(b.dataset.color));

  // ---- Page address (shareable links) ----
  // ?p=<property ID> opens that parcel; ?color=ppa opens the value-per-acre colors.
  // The map position stays in the part after # (handled by the map itself).
  function setParam(key, value) {
    const u = new URL(location.href);
    value == null ? u.searchParams.delete(key) : u.searchParams.set(key, value);
    history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash);
  }

  // ---- Filters ----
  function range(field, minId, maxId) {
    const lo = num($(minId).value), hi = num($(maxId).value), parts = [];
    if (lo != null) parts.push([">=", ["to-number", ["get", field], -1], lo]);
    if (hi != null) parts.push(["<=", ["to-number", ["get", field], 1e15], hi], ["has", field]);
    return parts;
  }
  function currentFilter() {
    return ["all",
      // Hide shapes with placeholder IDs (no BCAD account: roads, rights-of-way, common areas)
      ["!=", ["slice", ["to-string", ["get", "id"]], 0, 1], "-"],
      ["in", ["get", "c"], ["literal", [...state.types]]],
      ...range("tv", "v-min", "v-max"),
      ...range("yb", "y-min", "y-max"),
      ...range("ac", "a-min", "a-max"),
      ...(state.zip ? [["==", ["to-string", ["get", "z"]], state.zip]] : []),   // ZIP focus hides everything else
    ];
  }
  function applyFilters() {
    if (!map.getLayer("parcels-fill")) return;
    const f = currentFilter();
    map.setFilter("parcels-fill", f);
    map.setFilter("parcels-line", f);
    updateInView();
  }
  ["v-min", "v-max", "y-min", "y-max", "a-min", "a-max"].forEach(id => $(id).addEventListener("input", applyFilters));
  $("reset").onclick = () => {
    setZip("");
    ["v-min", "v-max", "y-min", "y-max", "a-min", "a-max"].forEach(id => $(id).value = "");
    state.types = new Set(TYPES.map(t => t.key));
    document.querySelectorAll("#types input").forEach(i => i.checked = true);
    applyFilters();
  };

  // ---- Property type list (with countywide counts) ----
  function renderTypes(counts = {}) {
    $("types").innerHTML = TYPES.map(t => `
      <label><input type="checkbox" data-k="${t.key}" checked>
        <span class="sw" style="background:${t.color}"></span>${t.label}
        <span class="n">${counts[t.key] ? counts[t.key].toLocaleString() : ""}</span></label>`).join("");
    document.querySelectorAll("#types input").forEach(i => i.onchange = () => {
      i.checked ? state.types.add(i.dataset.k) : state.types.delete(i.dataset.k);
      applyFilters();
    });
  }
  $("types-all").onclick = () => {
    const allOn = state.types.size === TYPES.length;
    state.types = new Set(allOn ? [] : TYPES.map(t => t.key));
    document.querySelectorAll("#types input").forEach(i => i.checked = !allOn);
    applyFilters();
  };
  renderTypes();

  // ---- ZIP focus: show only one ZIP's parcels, with that ZIP's totals ----
  let zipMeta = null;
  function setZip(z, fly) {
    state.zip = z || null;
    $("zip").value = z || "";
    setParam("zip", z || null);
    const box = $("zip-summary");
    if (!z || !zipMeta) { box.hidden = true; applyFilters(); return; }
    const b = zipMeta.zips[z], s = (zipMeta.zipStats || {})[z];
    if (fly && b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30 });
    if (s) {
      const top = Object.entries(s[2]).sort((x, y) => y[1] - x[1]).slice(0, 4)
        .map(([k, n]) => `${(TYPE[k] || TYPE.oth).label}: ${n.toLocaleString()}`).join("<br>");
      box.innerHTML = `ZIP ${z}: <span class="big">${s[0].toLocaleString()}</span> parcels &middot; <span class="big">${money(s[1])}</span> total value
        <br><span class="muted">${top}</span><br><button id="zip-clear" class="link">Show all of Bexar County</button>`;
      box.hidden = false;
      $("zip-clear").onclick = () => setZip("");
    }
    applyFilters();
  }

  // ---- ZIP list and counts ----
  const metaReady = (CFG.meta ? Promise.resolve(CFG.meta) : fetch(CFG.metaUrl).then(r => r.json()))
    .then(meta => {
      renderTypes(meta.counts);
      $("zip").innerHTML += Object.keys(meta.zips).map(z => `<option value="${z}">${z}</option>`).join("");
      zipMeta = meta;
      $("zip").onchange = e => setZip(e.target.value, true);
      const startZip = params.get("zip");
      if (startZip && meta.zips[startZip]) { const go = () => setZip(startZip, !params.get("p")); map.loaded() ? go() : map.once("load", go); }
      return meta;
    }).catch(() => null);

  // ---- Parcel card ----
  function showCard(p) {
    const t = TYPE[p.c] || TYPE.oth;
    const yb = num(p.yb), sf = num(p.sf), ac = num(p.ac);
    $("card-body").innerHTML = `
      <h3>${p.a || "No address on file"}</h3>
      <div class="kind"><span class="sw" style="background:${t.color}"></span>${t.label}${p.sc ? " &middot; BCAD code " + p.sc : ""}</div>
      <table>
        <tr class="total"><td>Total value (${CFG.dataYear})</td><td>${money(num(p.tv))}</td></tr>
        <tr><td>Land</td><td>${money(num(p.lv))}</td></tr>
        <tr><td>Improvements</td><td>${money(num(p.iv))}</td></tr>
        <tr><td>Acres</td><td>${ac == null ? "–" : ac.toFixed(3)}</td></tr>
        <tr><td>Land value per acre</td><td>${money(perAcre(p))}</td></tr>
        <tr><td>Building sq ft</td><td>${sf ? sf.toLocaleString() : "–"}</td></tr>
        <tr><td>Year built</td><td>${yb || "–"}</td></tr>
        <tr><td>ZIP code</td><td>${p.z || "–"}</td></tr>
        <tr><td>Property ID</td><td>${p.id}</td></tr>
      </table>
      <section id="hist" class="hist"><h4>Value history</h4><p class="foot">Loading…</p></section>
      <a class="cta" target="_blank" rel="noopener"
         href="https://bexar.trueautomation.com/clientdb/Property.aspx?cid=110&prop_id=${encodeURIComponent(p.id)}">View official BCAD record &rarr;</a>
      <button id="share" class="share">Copy link to this parcel</button>`;
    $("card").hidden = false;
    select(p.id);
    setParam("p", p.id);
    $("share").onclick = () => copyLink();
    showHistory(p);
  }

  // ---- Value history (Version 2) ----
  // history/h_NNN.json holds, for each of today's parcels, its records in earlier BCAD years:
  // [year index, land, improvements, flags, use code]. Flags: 1 exempt with no value reported,
  // 2 matched by lot number (Geo ID), 4 exempt. Market value = land + improvements.
  const histCache = {};
  let histMeta = null;
  const histBase = CFG.historyBase || "history/";
  const getJSON = url => fetch(url).then(r => r.ok ? r.json() : null).catch(() => null);
  const short$ = v => v >= 1e9 ? "$" + (v / 1e9).toFixed(1).replace(/\.0$/, "") + "B" : v >= 1e6 ? "$" + (v / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M"
    : v >= 1e3 ? "$" + Math.round(v / 1e3) + "K" : "$" + Math.round(v);
  async function showHistory(p) {
    const id = String(p.id), box = () => $("hist");
    histMeta ||= await getJSON(histBase + "meta.json");
    const file = "h_" + id.slice(-3).padStart(3, "0");
    histCache[file] ||= getJSON(histBase + file + ".json");
    const data = await histCache[file];
    if (!box() || String(state.selected) !== id) return;            // card changed meanwhile
    if (!histMeta || !data) { box().innerHTML = `<h4>Value history</h4><p class="foot">History could not be loaded.</p>`; return; }
    const years = histMeta.years, recs = data[id] || [];
    const rows = years.map((y, i) => {
      const r = recs.find(r => r[0] === i);
      if (!r) return { year: y, missing: true };
      const total = r[1] + r[2];
      return { year: y, land: r[1], impr: r[2], total, notReported: !!(r[3] & 1), geo: !!(r[3] & 2), exempt: !!(r[3] & 4),
               use: (histMeta.use[y] || {})[r[4]] || "" };
    });
    const tv = num(p.tv), lv = num(p.lv), iv = num(p.iv);
    rows.push({ year: CFG.dataYear, land: lv, impr: iv, total: tv, current: true, notReported: !(tv > 0) });
    const pts = rows.filter(r => !r.missing && !r.notReported && r.total > 0);
    const everExempt = rows.some(r => r.exempt || r.notReported && !r.current);
    const geo = rows.some(r => r.geo);
    let html = `<h4>Value history</h4>`;
    if (!recs.length) {
      html += `<p class="foot">No earlier BCAD record for this parcel. It was most likely created (subdivided or re-platted) after 2017, or it is a condo unit drawn as part of a shared parcel.</p>`;
      box().innerHTML = html; return;
    }
    const badges = [];
    if (everExempt) badges.push(`<span class="badge ex" title="Exempt properties often have no value reported in early years, and some exempt values are placeholders that are not reappraised. Treat growth figures with care.">Exempt in some years</span>`);
    if (geo) badges.push(`<span class="badge" title="The property ID changed, so the older record was matched by its lot number (Geo ID).">Matched by lot number</span>`);
    if (badges.length) html += `<div class="badges">${badges.join("")}</div>`;
    if (pts.length >= 2) {
      const a = pts[0], b = pts[pts.length - 1], x = b.total / a.total;
      const yrs = b.year - a.year, rate = yrs > 0 ? Math.pow(x, 1 / yrs) - 1 : 0;
      html += `<p class="headline">${a.year} → ${b.year}: <b>${money(a.total)}</b> → <b>${money(b.total)}</b> (${x >= 1 ? "×" + x.toFixed(1) : "−" + Math.round((1 - x) * 100) + "%"}
        · ${x >= 1 ? "+" : "−"}${Math.round(Math.abs(x - 1) * 100).toLocaleString()}% total · ${rate >= 0 ? "+" : "−"}${Math.abs(rate * 100).toFixed(1)}% a year)</p>`;
      html += `<div class="chart">${histChart(pts)}<div class="tip" hidden></div></div>`;
    } else if (pts.length === 1) {
      html += `<p class="headline">Only one year has a reported value (${pts[0].year}: <b>${money(pts[0].total)}</b>).</p>`;
    }
    html += `<details><summary>All years</summary><table class="years"><tr><th>Year</th><th>Land</th><th>Improv.</th><th>Total</th></tr>`;
    for (const r of rows.slice().reverse()) {
      if (r.year === CFG.dataYear) html += `<tr><td>${r.year}</td><td>${money(r.land)}</td><td>${money(r.impr)}</td><td>${money(r.total)}</td></tr>`;
      if (r.year === CFG.dataYear) { html += `<tr><td>2018–25</td><td colspan="3" class="note">Not yet added</td></tr>`; continue; }
      if (r.missing) html += `<tr><td>${r.year}</td><td colspan="3" class="note">No record for this parcel</td></tr>`;
      else if (r.notReported) html += `<tr><td>${r.year}</td><td colspan="3" class="note">Exempt, no value reported</td></tr>`;
      else html += `<tr title="${r.use}"><td>${r.year}</td><td>${money(r.land)}</td><td>${money(r.impr)}</td><td>${money(r.total)}</td></tr>`;
    }
    html += `</table></details><p class="foot">Total appraised (market) value from BCAD, in each year's dollars. This is not taxable value, which is lower after exemptions and caps. No data yet for 2018–2025.</p>`;
    box().innerHTML = html;
    wireChart(pts);
  }
  function histChart(pts) {
    const W = 300, H = 112, L = 38, R = 8, T = 8, B = 18;
    const x0 = 1998, x1 = CFG.dataYear, max = Math.max(...pts.map(p => p.total)) * 1.08;
    const X = y => L + (y - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - v / max) * (H - T - B);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Total appraised value by year">`;
    for (const f of [0, .5, 1]) { const v = max / 1.08 * f, y = Y(v);
      s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text class="axis" x="${L - 5}" y="${y + 3}" text-anchor="end">${short$(v)}</text>`; }
    for (const y of [1998, 2007, 2017, x1]) s += `<text class="axis" x="${X(y)}" y="${H - 4}" text-anchor="middle">${y}</text>`;
    const solid = pts.filter(p => p.year <= 2017), last17 = solid[solid.length - 1], now = pts.find(p => p.current);
    if (solid.length > 1) s += `<path class="line" d="${solid.map((p, i) => (i ? "L" : "M") + X(p.year) + " " + Y(p.total)).join(" ")}"/>`;
    if (last17 && now) s += `<path class="gap" d="M${X(last17.year)} ${Y(last17.total)} L${X(now.year)} ${Y(now.total)}"/>`;
    pts.forEach((p, i) => { s += `<circle class="pt" data-i="${i}" cx="${X(p.year)}" cy="${Y(p.total)}" r="4"/>`; });
    pts.forEach((p, i) => { s += `<circle class="hit" data-i="${i}" cx="${X(p.year)}" cy="${Y(p.total)}" r="12"/>`; });
    return s + `</svg>`;
  }
  function wireChart(pts) {
    const chart = document.querySelector("#hist .chart"); if (!chart) return;
    const tip = chart.querySelector(".tip"), svg = chart.querySelector("svg");
    const show = el => {
      const i = +el.dataset.i, p = pts[i], dot = svg.querySelector(`.pt[data-i="${i}"]`);
      svg.querySelectorAll(".pt.on").forEach(d => d.classList.remove("on")); dot.classList.add("on");
      const box = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, k = box.width / vb.width;
      tip.style.left = dot.cx.baseVal.value * k + "px"; tip.style.top = dot.cy.baseVal.value * k + "px";
      tip.innerHTML = `${p.year}: <b>${money(p.total)}</b>`; tip.hidden = false;
      const half = tip.offsetWidth / 2, x = dot.cx.baseVal.value * k;            // keep the tooltip inside the card
      tip.style.left = Math.min(Math.max(x, half), box.width - half) + "px";
    };
    svg.querySelectorAll(".hit").forEach(h => { h.addEventListener("mouseenter", () => show(h)); h.addEventListener("click", () => show(h)); });
    svg.addEventListener("mouseleave", () => { tip.hidden = true; svg.querySelectorAll(".pt.on").forEach(d => d.classList.remove("on")); });
  }
  function select(id) {
    state.selected = id;
    if (map.getLayer("parcels-selected"))
      map.setFilter("parcels-selected", ["==", ["to-string", ["get", "id"]], id ? String(id) : "__none__"]);
  }
  $("card-close").onclick = () => { $("card").hidden = true; select(null); setParam("p", null); };
  function copyLink() {
    const url = location.href, done = () => { $("share").textContent = "Link copied"; setTimeout(() => $("share") && ($("share").textContent = "Copy link to this parcel"), 2000); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, () => prompt("Copy this link:", url));
    else prompt("Copy this link:", url);
  }

  map.on("click", "parcels-fill", e => showCard(e.features[0].properties));
  let hovered = null;
  const srcLayer = CFG.geojson ? undefined : "parcels";
  map.on("mousemove", "parcels-fill", e => {
    map.getCanvas().style.cursor = "pointer";
    const id = e.features[0].id;
    if (hovered !== null && hovered !== id) map.setFeatureState({ source: "parcels", sourceLayer: srcLayer, id: hovered }, { hover: false });
    hovered = id;
    if (id != null) map.setFeatureState({ source: "parcels", sourceLayer: srcLayer, id }, { hover: true });
  });
  map.on("mouseleave", "parcels-fill", () => {
    map.getCanvas().style.cursor = "";
    if (hovered !== null) map.setFeatureState({ source: "parcels", sourceLayer: srcLayer, id: hovered }, { hover: false });
    hovered = null;
  });

  // ---- In-view summary and download ----
  function visibleParcels() {
    if (!map.getLayer("parcels-fill")) return [];
    const seen = new Map();
    for (const f of map.queryRenderedFeatures({ layers: ["parcels-fill"] })) seen.set(String(f.properties.id), f.properties);
    return [...seen.values()];
  }
  function updateInView() {
    if (map.getZoom() < 14) {
      $("inview").innerHTML = "Zoom in to see a summary of the parcels on screen.";
      $("download").disabled = true;
      return;
    }
    const ps = visibleParcels();
    const total = ps.reduce((s, p) => s + (num(p.tv) || 0), 0);
    const byType = {};
    ps.forEach(p => byType[p.c] = (byType[p.c] || 0) + 1);
    const top = Object.entries(byType).sort((a, b) => b[1] - a[1]).slice(0, 4)
      .map(([k, n]) => `${(TYPE[k] || TYPE.oth).label}: ${n.toLocaleString()}`).join("<br>");
    $("inview").innerHTML = `<span class="big">${ps.length.toLocaleString()}</span> parcels &middot;
      <span class="big">${money(total)}</span> total value<br><span class="muted">${top}</span>`;
    $("download").disabled = ps.length === 0;
  }
  map.on("idle", updateInView);
  $("download").onclick = () => {
    const ps = visibleParcels();
    const cols = [["id", "property_id"], ["a", "address"], ["z", "zip"], ["c", "type"], ["sc", "bcad_code"],
                  ["tv", "total_value"], ["lv", "land_value"], ["iv", "improvement_value"], ["ac", "acres"],
                  ["sf", "building_sqft"], ["yb", "year_built"], ["ppa", "land_value_per_acre"]];
    const esc = v => v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const rows = [cols.map(c => c[1]).join(",")].concat(
      ps.map(p => cols.map(([k]) => esc(k === "c" ? (TYPE[p.c] || TYPE.oth).label : k === "ppa" ? (perAcre(p) == null ? "" : Math.round(perAcre(p))) : p[k])).join(",")));
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `bexar-parcels-${CFG.dataYear}.csv` });
    a.click(); URL.revokeObjectURL(a.href);
  };

  // ---- Search (address or property ID) ----
  const shardCache = {};
  function shard(name) {
    if (CFG.searchData) return Promise.resolve(CFG.searchData[name] || []);
    return shardCache[name] ||= fetch(CFG.searchBase + name + ".json").then(r => r.ok ? r.json() : []).catch(() => []);
  }
  async function runSearch(q) {
    q = q.trim().toUpperCase();
    if (q.length < 3) return [];
    if (/^\d{4,}$/.test(q)) {                         // property ID
      const rows = await shard("id_" + q.slice(-2).padStart(2, "0"));
      return rows.filter(r => String(r[0]) === q).map(r => ({ label: "Property " + r[0], sub: "Property ID", lon: r[1], lat: r[2], id: r[0] }));
    }
    const word = q.split(/\s+/).find(w => /^[A-Z]/.test(w));
    if (!word) return [];
    const tokens = q.split(/\s+/);
    const rows = await shard("a_" + word[0].toLowerCase());
    const out = [];
    for (const r of rows) {
      if (tokens.every(t => r[0].includes(t))) { out.push({ label: r[0], sub: "Property ID " + r[3], lon: r[1], lat: r[2], id: r[3] }); if (out.length >= 8) break; }
    }
    return out;
  }
  let searchTimer;
  $("search").addEventListener("input", e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      const hits = await runSearch(e.target.value);
      $("results").innerHTML = hits.map((h, i) => `<li data-i="${i}">${h.label}<small>${h.sub}</small></li>`).join("")
        || (e.target.value.trim().length >= 3 ? "<li class='muted'>No matches. Try the street number and name.</li>" : "");
      $("results").hidden = !$("results").innerHTML;
      $("results").querySelectorAll("li[data-i]").forEach(li => li.onclick = () => {
        const h = hits[li.dataset.i];
        $("results").hidden = true;
        goToParcel(h.id, h.lon, h.lat, true);
      });
    }, 250);
  });
  document.addEventListener("click", e => { if (!e.target.closest(".search")) $("results").hidden = true; });

  // Move to a parcel and open its card once its shape has loaded.
  function goToParcel(id, lon, lat, animate) {
    const view = { center: [lon, lat], zoom: Math.max(map.getZoom(), 17.5) };
    animate ? map.flyTo(view) : map.jumpTo(view);
    const tryOpen = (left) => map.once("idle", () => {
      const f = map.getLayer("parcels-fill") && map.queryRenderedFeatures({ layers: ["parcels-fill"] })
        .find(f => String(f.properties.id) === String(id));
      if (f) showCard(f.properties);
      else if (left > 0) setTimeout(() => tryOpen(left - 1), 400);
      else select(id);
    });
    tryOpen(5);
  }

  // Opened from a shared parcel link: find the parcel's location, then open it.
  const linkedId = (params.get("p") || "").trim();
  if (/^\d+$/.test(linkedId)) {
    shard("id_" + linkedId.slice(-2).padStart(2, "0")).then(rows => {
      const r = rows.find(r => String(r[0]) === linkedId);
      if (!r) return;
      const go = () => goToParcel(r[0], r[1], r[2], false);
      map.loaded() ? go() : map.once("load", go);
    });
  }

  // ---- Zoom hint and loading bar ----
  const updateHint = () => $("hint").classList.toggle("off", map.getZoom() >= 14);
  map.on("zoomend", updateHint); updateHint();
  let loadTimer;
  map.on("dataloading", () => { clearTimeout(loadTimer); loadTimer = setTimeout(() => $("loading").hidden = false, 250); });
  map.on("idle", () => { clearTimeout(loadTimer); $("loading").hidden = true; });

  // ---- Contact email (put together in the browser so spam bots can't read it from the page) ----
  document.querySelectorAll("a.mail").forEach(el => {
    const addr = el.dataset.u + "@" + el.dataset.d;
    el.href = "mailto:" + addr + "?subject=" + encodeURIComponent("Bexar Data Maps");
    el.textContent = addr;
  });

  // ---- About ----
  $("about-open").onclick = () => $("about").showModal();
  $("about-close").onclick = () => $("about").close();
  $("about").addEventListener("click", e => { if (e.target === $("about")) $("about").close(); });

  // ---- Welcome screen ----
  (function intro() {
    const el = $("intro");
    if (!document.body.classList.contains("intro-on")) { el.remove(); return; }
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const home = { center: [-98.492, 29.431], zoom: 12.25 }; // land on the urban core; its tiles are already loaded

    // Slow push-in, framed tight on the urban core so the county line never shows.
    const from = { lng: -98.497, lat: 29.437, z: 12.55 }, to = { lng: -98.488, lat: 29.428, z: 12.95 }, span = 45000;
    map.jumpTo({ center: [from.lng, from.lat], zoom: from.z });
    let raf = 0;
    const t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / span), e = t * (2 - t) * 0.5 + t * 0.5; // gentle ease-out
      map.jumpTo({ center: [from.lng + (to.lng - from.lng) * e, from.lat + (to.lat - from.lat) * e], zoom: from.z + (to.z - from.z) * e });
      if (t < 1) raf = requestAnimationFrame(step);
    };
    if (!reduce) raf = requestAnimationFrame(step);

    // Blueprint look: parcels drawn as faint signature-blue outlines until the visitor enters.
    const ready = () => document.body.classList.add("intro-ready");
    setTimeout(ready, 5000);                       // never leave the screen dark for long
    let blueprintOn = false, savedFill = null;
    function blueprint() {
      if (blueprintOn || !map.getLayer("parcels-fill")) return;
      blueprintOn = true;
      savedFill = map.getPaintProperty("parcels-fill", "fill-opacity");
      map.setPaintProperty("parcels-fill", "fill-opacity", 0);
      map.addLayer({ id: "intro-lines", type: "line", source: "parcels", ...layerSource,
        paint: { "line-color": "#00B4D8", "line-opacity": 0.6, "line-width": 0.7 } });
      map.once("idle", ready);                     // reveal once the first view has drawn
    }
    map.on("styledata", blueprint);
    blueprint();
    function bloom() {
      map.off("styledata", blueprint);
      if (!blueprintOn) return;
      const target = Array.isArray(savedFill) ? savedFill[savedFill.length - 1] : (savedFill ?? 0.62);
      const t1 = performance.now(), D = reduce ? 1 : 1500;
      const fade = now => {
        const k = Math.min(1, (now - t1) / D), e = 1 - Math.pow(1 - k, 3);
        if (map.getLayer("parcels-fill")) map.setPaintProperty("parcels-fill", "fill-opacity", target * e);
        if (map.getLayer("intro-lines")) map.setPaintProperty("intro-lines", "line-opacity", 0.6 * (1 - e));
        if (k < 1) return requestAnimationFrame(fade);
        if (map.getLayer("parcels-fill")) map.setPaintProperty("parcels-fill", "fill-opacity", savedFill);
        if (map.getLayer("intro-lines")) map.removeLayer("intro-lines");
      };
      requestAnimationFrame(fade);
    }

    // Count up to the real parcel total.
    window.BDM_INTRO_READY = true;
    metaReady.then(meta => {
      const total = meta && meta.counts ? Object.values(meta.counts).reduce((a, b) => a + (+b || 0), 0) : 0;
      if (!total) return;
      const line = $("intro-count");
      line.innerHTML = '<span id="intro-n">0</span> parcels mapped';
      const n = $("intro-n");
      if (reduce) { n.textContent = total.toLocaleString(); return; }
      const start = performance.now() + 1500, dur = 1900;
      const tick = now => {
        const t = Math.min(1, Math.max(0, (now - start) / dur));
        const e = 1 - Math.pow(1 - t, 4);
        n.textContent = Math.round(total * e).toLocaleString();
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    let done = false;
    function enter() {
      if (done) return; done = true;
      try { sessionStorage.setItem("bdm-intro-seen", "1"); } catch (e) {}   // once per browser session (each new tab or visit)
      cancelAnimationFrame(raf);
      ready();
      bloom();
      el.classList.add("leaving");
      document.body.classList.remove("intro-on");
      document.body.classList.add("intro-in");
      map.resize();                                // map returns to its normal frame first
      map.easeTo({ ...home, duration: reduce ? 0 : 1600, easing: t => 1 - Math.pow(1 - t, 3) });
      document.removeEventListener("keydown", onKey);
      setTimeout(() => { el.remove(); document.body.classList.remove("intro-in"); }, 1400);
    }
    const onKey = e => { if (e.key === "Enter" || e.key === "Escape" || e.key === " ") { e.preventDefault(); enter(); } };
    document.addEventListener("keydown", onKey);
    el.addEventListener("click", enter);
    $("intro-enter").focus({ preventScroll: true });
  })();

  setColor(state.color);

  // ---- Mobile panel ----
  $("panel-toggle").onclick = () => $("panel").classList.toggle("open");
})();
