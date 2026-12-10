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
  const state = { base: "dark", types: new Set(TYPES.map(t => t.key)), selected: null,
                  color: params.get("color") === "ppa" ? "ppa" : "type" };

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
        "fill-color": state.color === "ppa" ? ppaColor : typeColor,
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
    document.body.dataset.theme = base === "light" ? "light" : "dark";
    document.querySelectorAll(".basemaps button").forEach(b => b.classList.toggle("on", b.dataset.base === base));
    stylePending = true;
    map.setStyle(BASEMAPS[base], { diff: false });
  }
  document.querySelectorAll(".basemaps button").forEach(b => b.onclick = () => setBase(b.dataset.base));

  // ---- Color mode ----
  function setColor(mode) {
    state.color = mode;
    document.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", b.dataset.color === mode));
    $("ppa-legend").hidden = mode !== "ppa";
    if (map.getLayer("parcels-fill")) map.setPaintProperty("parcels-fill", "fill-color", mode === "ppa" ? ppaColor : typeColor);
    setParam("color", mode === "ppa" ? "ppa" : null);
  }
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

  // ---- ZIP list and counts ----
  const metaReady = (CFG.meta ? Promise.resolve(CFG.meta) : fetch(CFG.metaUrl).then(r => r.json()))
    .then(meta => {
      renderTypes(meta.counts);
      $("zip").innerHTML += Object.keys(meta.zips).map(z => `<option value="${z}">${z}</option>`).join("");
      $("zip").onchange = e => {
        const b = meta.zips[e.target.value];
        if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30 });
      };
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
      <a class="cta" target="_blank" rel="noopener"
         href="https://bexar.trueautomation.com/clientdb/Property.aspx?cid=110&prop_id=${encodeURIComponent(p.id)}">View official BCAD record &rarr;</a>
      <button id="share" class="share">Copy link to this parcel</button>`;
    $("card").hidden = false;
    select(p.id);
    setParam("p", p.id);
    $("share").onclick = () => copyLink();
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

  setColor(state.color);

  // ---- Mobile panel ----
  $("panel-toggle").onclick = () => $("panel").classList.toggle("open");
})();
