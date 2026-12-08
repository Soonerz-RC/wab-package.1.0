/*
 * WAB Package 1.0 — front-end shared module
 *
 * Vanilla ES2020+. No framework, no bundler, no build step.
 *
 * Exports (attached to window.wab):
 *   loadJSON(path)           - fetch and parse a JSON file under data/
 *   formatNumber(n, opts)    - locale-aware number formatting
 *   formatCurrency(n, opts)  - whole-dollar currency formatting
 *   formatPercent(decimal)   - 0.1875 -> "18.75%"
 *   formatDate(iso)          - "2024-12-14" -> "Dec 14, 2024"
 *   formatStatus(category)   - friendly label for status_category enum
 *   initIndex()              - page bootstrap for index.html
 *   initTracts()             - page bootstrap for tracts.html (Phase 5 part 2)
 */

(function () {
  "use strict";

  // -------------------------------------------------------------------------
  // Fetch + cache
  // -------------------------------------------------------------------------

  const _cache = new Map();

  async function loadJSON(path) {
    if (_cache.has(path)) return _cache.get(path);
    const url = new URL(path, document.baseURI).toString();
    const res = await fetch(url, { credentials: "omit" });
    if (!res.ok) {
      throw new Error(`Failed to load ${path}: HTTP ${res.status}`);
    }
    const json = await res.json();
    _cache.set(path, json);
    return json;
  }

  // -------------------------------------------------------------------------
  // Formatters
  // -------------------------------------------------------------------------

  function formatNumber(n, opts = {}) {
    if (n === null || n === undefined) return "—";
    const { decimals = 0, thousands = true } = opts;
    if (typeof n !== "number" || isNaN(n)) return "—";
    return n.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: thousands,
    });
  }

  function formatCurrency(n, opts = {}) {
    if (n === null || n === undefined) return "—";
    if (typeof n !== "number" || isNaN(n)) return "—";
    const { compact = false } = opts;
    if (compact && Math.abs(n) >= 1_000_000) {
      return "$" + (n / 1_000_000).toFixed(2) + "M";
    }
    if (compact && Math.abs(n) >= 1_000) {
      return "$" + (n / 1_000).toFixed(0) + "K";
    }
    return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }

  function formatPercent(decimal, opts = {}) {
    if (decimal === null || decimal === undefined) return "—";
    if (typeof decimal !== "number" || isNaN(decimal)) return "—";
    const { decimals = 2 } = opts;
    return (decimal * 100).toFixed(decimals) + "%";
  }

  function formatDate(iso) {
    if (!iso) return "—";
    if (iso === "HBP") return "HBP";
    const d = new Date(iso + (iso.length === 10 ? "T12:00:00Z" : ""));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  }

  function formatStatus(category) {
    const map = {
      LEASED: "Leased",
      HBP: "HBP",
      OPEN: "Open",
      PENDING: "Pending",
      OTHER: "Other",
      NON_PRODUCING: "Non-producing",
    };
    return map[category] || category || "—";
  }

  // -------------------------------------------------------------------------
  // CSV export helpers
  //
  // RFC-4180-flavored CSV with a UTF-8 BOM so Excel opens it cleanly on both
  // macOS and Windows. Values are wrapped in double quotes only when they
  // contain a comma, double-quote, CR, or LF; internal double-quotes are
  // escaped by doubling. Line endings are CRLF, the Excel-friendly default.
  // -------------------------------------------------------------------------
  function _csvEscape(v) {
    if (v === null || v === undefined) return "";
    const s = typeof v === "string" ? v : String(v);
    if (
      s.indexOf(",") !== -1 ||
      s.indexOf('"') !== -1 ||
      s.indexOf("\n") !== -1 ||
      s.indexOf("\r") !== -1
    ) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function _buildCSV(headers, objectRows) {
    const lines = [headers.map(_csvEscape).join(",")];
    for (const row of objectRows) {
      lines.push(headers.map((h) => _csvEscape(row[h])).join(","));
    }
    // Prepend the UTF-8 BOM (U+FEFF) so Excel on Windows and macOS reads
    // special characters (em-dashes, the maroon "&" entity in some notes,
    // accented county names) cleanly without mojibake.
    return "﻿" + lines.join("\r\n");
  }

  function _triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], {
      type: (mimeType || "text/plain") + ";charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    // Cleanup on next tick so Safari has time to honor the click.
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 0);
  }

  // CSV column order for tract exports. Mineral-only columns are emitted as
  // empty strings for ORRI rows and vice versa, so the schema is stable
  // across the whole file (one header row, one column per concept).
  const TRACT_CSV_HEADERS = [
    "tract_id",
    "type",
    "county",
    "str",
    "township_range",
    "deal_name",
    "nma",
    "nra",
    "royalty",
    "status_category",
    "status_raw",
    "date_of_lease",
    "lease_expiration",
    "sales_revenue",
    "sales_per_nra",
    "sales_per_nma",
    "regulatory_status",
    "regulatory_url",
    "lease_url",
    "notes",
  ];

  function _tractToCSVRow(t) {
    return {
      tract_id: t.tract_id || "",
      type: t.type || "",
      county: t.county || "",
      str: t.str || "",
      township_range: t.township_range || "",
      deal_name: t.type === "mineral" ? t.deal_name || "" : "",
      nma: t.type === "mineral" && t.nma != null ? t.nma : "",
      nra: t.nra != null ? t.nra : "",
      royalty: t.type === "mineral" && t.royalty != null ? t.royalty : "",
      status_category: t.status_category || "",
      status_raw: t.status_raw || "",
      date_of_lease: t.type === "orri" ? t.date_of_lease || "" : "",
      lease_expiration: t.lease_expiration || "",
      sales_revenue: t.sales_revenue != null ? t.sales_revenue : "",
      sales_per_nra: t.sales_per_nra != null ? t.sales_per_nra : "",
      sales_per_nma:
        t.type === "mineral" && t.sales_per_nma != null ? t.sales_per_nma : "",
      regulatory_status: t.regulatory_status || "",
      regulatory_url: t.regulatory_url || "",
      lease_url: t.lease_url || "",
      notes: t.notes || "",
    };
  }

  function _isoDateForFilename(maybeIso) {
    // Accepts an ISO date or null; returns YYYY-MM-DD. Falls back to today.
    if (maybeIso && typeof maybeIso === "string") {
      const m = maybeIso.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    }
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  // Display-only smart title-case: any whitespace-separated token that is
  // entirely uppercase letters AND at least 5 characters gets title-cased
  // ("MEWBOURNE" → "Mewbourne"). Shorter all-caps tokens are preserved as
  // acronyms ("BCE", "OCC", "TPC", "GBK"). Mixed-case tokens are left alone
  // ("Reign", "Mewbourne", "BCE Mach Reg"). Source data is unchanged; this
  // is purely a presentation transform for inventory-typed labels.
  function _smartTitleCase(s) {
    if (!s || typeof s !== "string") return s;
    return s.split(/\s+/).map((tok) => {
      if (tok.length >= 5 && /^[A-Z]+$/.test(tok)) {
        return tok.charAt(0) + tok.slice(1).toLowerCase();
      }
      return tok;
    }).join(" ");
  }

  // -------------------------------------------------------------------------
  // Render error helper
  // -------------------------------------------------------------------------

  function renderError(el, err) {
    if (!el) return;
    // Safe DOM clearing (avoid innerHTML)
    while (el.firstChild) el.removeChild(el.firstChild);
    const msg = document.createElement("div");
    msg.className = "error-box";
    msg.textContent =
      "Could not load data: " +
      (err && err.message ? err.message : String(err));
    el.appendChild(msg);
    if (window.console) {
      console.error("[wab]", err);
    }
  }

  // -------------------------------------------------------------------------
  // Index page bootstrap
  // -------------------------------------------------------------------------

  async function initIndex() {
    const root = document.querySelector("[data-page='index']");
    if (!root) return;

    try {
      const [tractsDoc, pricesDoc, metaDoc] = await Promise.all([
        loadJSON("data/tracts.json"),
        loadJSON("data/prices.json").catch(() => null),
        loadJSON("data/meta.json"),
      ]);

      const tracts = tractsDoc.tracts || [];

      // Headline metrics — sections (deduplicated) rather than tract counts.
      const minerals = tracts.filter((t) => t.type === "mineral");
      const orris = tracts.filter((t) => t.type === "orri");
      const hbpOrris = orris.filter((t) => t.status_category === "HBP");
      const nonHbpOrris = orris.filter(
        (t) => t.status_category === "NON_PRODUCING"
      );

      const uniqStr = (rows) =>
        Array.from(new Set(rows.map((t) => t.str))).length;

      const totalSections = uniqStr(tracts);
      const mineralSections = uniqStr(minerals);
      const hbpOrriSections = uniqStr(hbpOrris);
      const nonHbpOrriSections = uniqStr(nonHbpOrris);

      const sumOf = (rows, key) =>
        rows.reduce((s, t) => s + (t[key] || 0), 0);
      const mineralNMA = sumOf(minerals, "nma");
      const mineralNRA = sumOf(minerals, "nra");
      const hbpNRA = sumOf(hbpOrris, "nra");
      const nonHbpNRA = sumOf(nonHbpOrris, "nra");

      // Asking-price components. Both mineral and ORRI tracts now carry
      // a sales_revenue field, so the package ask is a simple sum across
      // both types. (ORRI sales_revenue is computed at ingest time per
      // spec §4.4: NRA × $3500/NRA for HBP, NRA × $1500/NRA for non-HBP.)
      const mineralAsk = sumOf(minerals, "sales_revenue");
      const orriAsk = sumOf(orris, "sales_revenue");
      const packageAsk = mineralAsk + orriAsk;

      // Average price per NRA across the whole package (mineral NRA + all ORRI NRA).
      // Computed from package-level totals rather than averaging per-tract rates so
      // it reflects the blended $/NRA a buyer would pay on the package as offered.
      const totalPackageNRA = mineralNRA + hbpNRA + nonHbpNRA;
      const avgPricePerNRA = totalPackageNRA > 0 ? packageAsk / totalPackageNRA : 0;

      // Big-number values
      _setMetric(root, "total-sections", formatNumber(totalSections));
      _setMetric(root, "mineral-sections", formatNumber(mineralSections));
      _setMetric(root, "hbp-orri-sections", formatNumber(hbpOrriSections));
      _setMetric(root, "nonhbp-orri-sections", formatNumber(nonHbpOrriSections));
      _setMetric(root, "package-ask", formatCurrency(packageAsk, { compact: true }));

      // Sub-number values (label/value pairs inside each card)
      _setText(root, "mineral-nma", formatNumber(mineralNMA, { decimals: 1 }));
      _setText(root, "mineral-nra", formatNumber(mineralNRA, { decimals: 1 }));
      _setText(root, "hbp-orri-nra", formatNumber(hbpNRA, { decimals: 1 }));
      _setText(root, "nonhbp-orri-nra", formatNumber(nonHbpNRA, { decimals: 1 }));
      _setText(root, "mineral-ask", formatCurrency(mineralAsk));
      _setText(root, "orri-ask", formatCurrency(orriAsk));
      _setText(root, "avg-price-per-nra", "$" + formatNumber(avgPricePerNRA, { decimals: 0 }) + "/NRA");

      // Hero subtitle counties — dynamic from data
      const counties = Array.from(new Set(tracts.map((t) => t.county))).sort();
      _setText(root, "county-count-word", _countWord(counties.length));
      _setText(root, "county-list", _formatList(counties));

      // Price block
      if (pricesDoc) {
        const wti = pricesDoc.wti;
        const hh = pricesDoc.henry_hub;
        _setText(root, "price-asof", "as of " + formatDate(pricesDoc.as_of));
        _setText(root, "wti-close", "$" + formatNumber(wti.close_usd, { decimals: 2 }));
        _setText(root, "wti-delta", _deltaLabel(wti.change_usd, wti.change_pct));
        _setDeltaClass(root, "wti-delta", wti.change_usd);
        _setText(root, "hh-close", "$" + formatNumber(hh.close_usd_mmbtu, { decimals: 2 }));
        _setText(root, "hh-delta", _deltaLabel(hh.change_usd, hh.change_pct));
        _setDeltaClass(root, "hh-delta", hh.change_usd);
      } else {
        _setText(root, "wti-close", "—");
        _setText(root, "hh-close", "—");
      }

      // Activity summary from meta.json
      const mr = (metaDoc && metaDoc.matching_report) || {};
      _setMetric(
        root,
        "activity-permits",
        formatNumber(mr.permits_affecting_owned_tracts || 0)
      );
      _setMetric(
        root,
        "activity-production",
        formatNumber(mr.production_affecting_owned_tracts || 0)
      );
      _setMetric(
        root,
        "activity-leasing",
        formatNumber(mr.leases_affecting_owned_tracts || 0)
      );
      _setMetric(
        root,
        "activity-regulatory",
        formatNumber(mr.regulatory_affecting_owned_tracts || 0)
      );
      _setText(
        root,
        "activity-asof",
        "as of " + formatDate((metaDoc && metaDoc.generated_at) || "")
      );

      // Footer source markers
      _setText(
        root,
        "data-asof",
        formatDate((metaDoc && metaDoc.generated_at) || "")
      );
      _setText(
        root,
        "inventory-file",
        (metaDoc && metaDoc.inventory_file) || "—"
      );
      _setText(
        root,
        "oseberg-folder",
        (metaDoc && metaDoc.oseberg_folder) || "—"
      );

      // Footprint map — preview card on Overview + interactive modal expand
      _initFootprint(root, tracts).catch((err) => {
        // Footprint failure should not blank the rest of the page.
        if (window.console) console.error("[wab] footprint init failed:", err);
      });
    } catch (err) {
      renderError(root, err);
    }
  }

  // -------------------------------------------------------------------------
  // Oklahoma footprint — small clickable preview on Overview, full
  // interactive map in modal. SVG is fetched once and reused for both.
  // -------------------------------------------------------------------------

  // 5-digit state+county FIPS codes for the four owned counties.
  const FOOTPRINT_OWNED = {
    "40015": "Caddo",
    "40039": "Custer",
    "40129": "Roger Mills",
    "40149": "Washita",
  };

  async function _initFootprint(root, tracts) {
    const preview = root.querySelector("[data-footprint-preview]");
    const openBtn = root.querySelector("[data-footprint-open]");
    const modal = document.querySelector("[data-county-modal]");
    if (!preview || !modal) return;

    // Per-county aggregates from the tract list
    const byCounty = _aggregateCountyMetrics(tracts);

    // Load SVG once, reuse for preview + modal
    let svgText;
    try {
      const res = await fetch("assets/ok-counties.svg", { cache: "force-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      svgText = await res.text();
    } catch (err) {
      // Fail soft: hide the card if the map asset can't load.
      if (openBtn) openBtn.style.display = "none";
      throw err;
    }

    // Inject into preview (non-interactive thumbnail)
    preview.innerHTML = svgText;
    _markOwnedCounties(preview);

    // Wire button → open modal. Lazy-populate the modal SVG on first open.
    let modalReady = false;
    openBtn.addEventListener("click", () => {
      if (!modalReady) {
        const mapHost = modal.querySelector("[data-county-map-full]");
        mapHost.innerHTML = svgText;
        _markOwnedCounties(mapHost, { interactive: true });
        _wireCountyClicks(mapHost, modal, byCounty);
        modalReady = true;
      }
      _openCountyModal(modal);
    });

    // Close handlers (backdrop, X button, Escape key)
    modal.querySelectorAll("[data-county-modal-close]").forEach((el) => {
      el.addEventListener("click", () => _closeCountyModal(modal));
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) _closeCountyModal(modal);
    });
  }

  function _aggregateCountyMetrics(tracts) {
    const acc = {};
    for (const t of tracts) {
      const c = t.county;
      if (!c) continue;
      if (!acc[c]) {
        acc[c] = {
          county: c,
          tract_count: 0,
          mineral_count: 0,
          mineral_nma: 0,
          mineral_nra: 0,
          mineral_royalty_acres: 0,
          hbp_count: 0,
          hbp_nra: 0,
          nonhbp_count: 0,
          nonhbp_nra: 0,
          total_nra: 0,
          total_price: 0,
          _sections: new Set(),
        };
      }
      const a = acc[c];
      a.tract_count += 1;
      if (t.str) a._sections.add(t.str);
      a.total_nra += t.nra || 0;
      a.total_price += t.sales_revenue || 0;
      if (t.type === "mineral") {
        a.mineral_count += 1;
        a.mineral_nma += t.nma || 0;
        a.mineral_nra += t.nra || 0;
        a.mineral_royalty_acres += (t.nma || 0) * (t.royalty || 0);
      } else if (t.type === "orri") {
        if (t.status_category === "HBP") {
          a.hbp_count += 1;
          a.hbp_nra += t.nra || 0;
        } else {
          a.nonhbp_count += 1;
          a.nonhbp_nra += t.nra || 0;
        }
      }
    }
    for (const c in acc) {
      const a = acc[c];
      a.section_count = a._sections.size;
      a.blended_royalty =
        a.mineral_nma > 0 ? a.mineral_royalty_acres / a.mineral_nma : 0;
      a.price_per_nra = a.total_nra > 0 ? a.total_price / a.total_nra : 0;
      delete a._sections;
    }
    return acc;
  }

  function _markOwnedCounties(host, opts = {}) {
    Object.keys(FOOTPRINT_OWNED).forEach((fips) => {
      const p = host.querySelector(`.ok-county[data-fips="${fips}"]`);
      if (!p) return;
      p.classList.add("ok-county--owned");
      if (opts.interactive) {
        p.classList.add("ok-county--interactive");
        const countyName = FOOTPRINT_OWNED[fips];
        p.setAttribute("tabindex", "0");
        p.setAttribute("role", "button");
        p.setAttribute("aria-label", countyName + " County — view details");
      }
    });
  }

  function _wireCountyClicks(mapHost, modal, byCounty) {
    mapHost.addEventListener("click", (e) => {
      const path = e.target.closest(".ok-county--interactive");
      if (!path) {
        _hideCountyPopover(modal);
        return;
      }
      _showCountyPopover(modal, path, byCounty, e);
      e.stopPropagation();
    });
    // Outside click closes popover
    modal
      .querySelector(".county-modal__body")
      .addEventListener("click", (e) => {
        if (!e.target.closest(".ok-county--interactive") &&
            !e.target.closest(".county-popover")) {
          _hideCountyPopover(modal);
        }
      });
    // Keyboard activation for accessibility
    mapHost.addEventListener("keydown", (e) => {
      const path = e.target.closest(".ok-county--interactive");
      if (!path) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const rect = path.getBoundingClientRect();
        const fakeEvt = {
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        };
        _showCountyPopover(modal, path, byCounty, fakeEvt);
      }
    });
  }

  function _openCountyModal(modal) {
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function _closeCountyModal(modal) {
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    _hideCountyPopover(modal);
    // Clear any active highlight on counties
    modal.querySelectorAll(".ok-county--active").forEach((p) =>
      p.classList.remove("ok-county--active")
    );
  }

  function _hideCountyPopover(modal) {
    const pop = modal.querySelector("[data-county-popover]");
    if (pop) pop.hidden = true;
    modal.querySelectorAll(".ok-county--active").forEach((p) =>
      p.classList.remove("ok-county--active")
    );
  }

  function _showCountyPopover(modal, pathEl, byCounty, evt) {
    const fips = pathEl.dataset.fips;
    const countyName = FOOTPRINT_OWNED[fips];
    const agg = byCounty[countyName];
    const pop = modal.querySelector("[data-county-popover]");
    if (!pop || !countyName) return;
    // Visual highlight
    modal.querySelectorAll(".ok-county--active").forEach((p) =>
      p.classList.remove("ok-county--active")
    );
    pathEl.classList.add("ok-county--active");

    pop.innerHTML = "";
    const title = document.createElement("div");
    title.className = "county-pop__title";
    title.textContent = countyName + " County";
    pop.appendChild(title);

    const meta = document.createElement("div");
    meta.className = "county-pop__meta";
    if (agg) {
      meta.textContent =
        agg.section_count +
        " section" +
        (agg.section_count === 1 ? "" : "s") +
        " · " +
        agg.tract_count +
        " tract" +
        (agg.tract_count === 1 ? "" : "s");
    } else {
      meta.textContent = "No tracts in this county";
    }
    pop.appendChild(meta);

    if (agg) {
      const rows = document.createElement("dl");
      rows.className = "county-pop__rows";
      const addRow = (dtText, ddText) => {
        const row = document.createElement("div");
        const dt = document.createElement("dt");
        dt.textContent = dtText;
        const dd = document.createElement("dd");
        dd.textContent = ddText;
        row.appendChild(dt);
        row.appendChild(dd);
        rows.appendChild(row);
      };
      if (agg.mineral_count > 0) {
        addRow(
          "Mineral",
          agg.mineral_count +
            " tracts · " +
            formatNumber(agg.mineral_nra, { decimals: 1 }) +
            " NRA"
        );
        addRow("NMA", formatNumber(agg.mineral_nma, { decimals: 1 }));
        addRow("Blended royalty", formatPercent(agg.blended_royalty));
      }
      if (agg.hbp_count > 0) {
        addRow(
          "ORRI (HBP)",
          agg.hbp_count +
            " tracts · " +
            formatNumber(agg.hbp_nra, { decimals: 1 }) +
            " NRA"
        );
      }
      if (agg.nonhbp_count > 0) {
        addRow(
          "ORRI (non-HBP)",
          agg.nonhbp_count +
            " tracts · " +
            formatNumber(agg.nonhbp_nra, { decimals: 1 }) +
            " NRA"
        );
      }
      // Divider
      const div = document.createElement("div");
      div.className = "county-pop__divider";
      rows.appendChild(div);
      addRow("Allocated price", formatCurrency(agg.total_price));
      addRow(
        "$/NRA (county avg)",
        "$" + formatNumber(agg.price_per_nra, { decimals: 0 })
      );
      pop.appendChild(rows);

      const link = document.createElement("a");
      link.className = "county-pop__link";
      link.href = "tracts.html?county=" + encodeURIComponent(countyName);
      link.textContent = "View tracts in " + countyName + " →";
      pop.appendChild(link);
    }

    pop.hidden = false;

    // Position relative to the modal body. Place near the click; nudge inside
    // bounds so the popover doesn't escape the right or bottom edge.
    const body = modal.querySelector(".county-modal__body");
    const bodyRect = body.getBoundingClientRect();
    const popW = 320; // a bit wider than the CSS to leave breathing room
    const popH = pop.offsetHeight || 280;
    let x = evt.clientX - bodyRect.left + body.scrollLeft + 14;
    let y = evt.clientY - bodyRect.top + body.scrollTop + 14;
    const maxX = body.scrollLeft + bodyRect.width - popW - 12;
    const maxY = body.scrollTop + bodyRect.height - popH - 12;
    if (x > maxX) x = Math.max(8, maxX);
    if (y > maxY) y = Math.max(8, maxY);
    pop.style.left = x + "px";
    pop.style.top = y + "px";
  }

  function _setMetric(root, key, value) {
    const el = root.querySelector(`[data-metric='${key}']`);
    if (el) el.textContent = value;
  }

  function _setText(root, key, value) {
    const el = root.querySelector(`[data-text='${key}']`);
    if (el) el.textContent = value;
  }

  function _setDeltaClass(root, key, changeUsd) {
    const el = root.querySelector(`[data-text='${key}']`);
    if (!el) return;
    el.classList.remove("delta-up", "delta-down", "delta-flat");
    if (changeUsd > 0) el.classList.add("delta-up");
    else if (changeUsd < 0) el.classList.add("delta-down");
    else el.classList.add("delta-flat");
  }

  function _countWord(n) {
    const words = ["zero", "one", "two", "three", "four", "five", "six",
                   "seven", "eight", "nine", "ten"];
    return words[n] || String(n);
  }

  function _formatList(items) {
    // Oxford comma: "A and B", "A, B, and C", "A, B, C, and D"
    if (!items || items.length === 0) return "";
    if (items.length === 1) return items[0];
    if (items.length === 2) return items[0] + " and " + items[1];
    return items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
  }

  function _deltaLabel(changeUsd, changePct) {
    if (changeUsd === null || changeUsd === undefined) return "—";
    const sign = changeUsd > 0 ? "+" : changeUsd < 0 ? "" : "±";
    const usd =
      sign +
      "$" +
      Math.abs(changeUsd).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    const pct =
      (changePct > 0 ? "+" : changePct < 0 ? "" : "±") +
      (changePct * 100).toFixed(2) +
      "%";
    return `${usd} (${pct})`;
  }

  // -------------------------------------------------------------------------
  // Tracts page bootstrap
  // -------------------------------------------------------------------------

  // Sortable column keys -> getter that returns a comparable value.
  // Numbers stay numeric; strings become lowercased strings; nulls sort last.
  function _comparable(tract, key) {
    let v;
    if (key === "deal_name") {
      v = tract.deal_name || (tract.type === "orri" ? "ORRI" : "");
    } else if (key === "lease_expiration") {
      // "HBP" should sort apart from real dates. Treat HBP as "9999-99-99".
      v = tract.lease_expiration === "HBP" ? "9999-99-99" : (tract.lease_expiration || "");
    } else {
      v = tract[key];
    }
    if (v === null || v === undefined) return null;
    return v;
  }

  function _compareTracts(a, b, key, dir) {
    const av = _comparable(a, key);
    const bv = _comparable(b, key);
    // Nulls always sort last regardless of direction
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    if (typeof av === "number" && typeof bv === "number") {
      return dir === "asc" ? av - bv : bv - av;
    }
    const cmp = String(av).toLowerCase().localeCompare(String(bv).toLowerCase());
    return dir === "asc" ? cmp : -cmp;
  }

  function _pillClassFor(category) {
    const c = String(category || "").toLowerCase().replace(/_/g, "-");
    return "pill pill--" + c;
  }

  function _td(textOrNode, opts = {}) {
    const cell = document.createElement("td");
    if (opts.cls) cell.className = opts.cls;
    if (textOrNode instanceof Node) {
      cell.appendChild(textOrNode);
    } else {
      cell.textContent = (textOrNode === null || textOrNode === undefined) ? "—" : String(textOrNode);
    }
    return cell;
  }

  function _renderTractRow(t) {
    const tr = document.createElement("tr");

    // ID — link to tract.html (target may 404 until Phase 6 ships)
    const idCell = document.createElement("td");
    idCell.className = "data-table__cell--id";
    const idLink = document.createElement("a");
    idLink.href = "tract.html?id=" + encodeURIComponent(t.tract_id);
    idLink.textContent = t.tract_id;
    idCell.appendChild(idLink);
    tr.appendChild(idCell);

    // County
    tr.appendChild(_td(t.county));

    // STR
    tr.appendChild(_td(t.str, { cls: "data-table__cell--str" }));

    // (Deal/Type column removed per Gib's review — Notes column replaces it
    // below, after Status. Deal name is still surfaced on tract detail pages
    // and in the tract list's ID-link tooltip / title bar.)

    // NMA (mineral only)
    if (t.type === "mineral") {
      tr.appendChild(_td(formatNumber(t.nma, { decimals: 2 }), { cls: "data-table__cell--num" }));
    } else {
      tr.appendChild(_td("—", { cls: "data-table__cell--num data-table__cell--muted" }));
    }

    // NRA (both)
    tr.appendChild(_td(formatNumber(t.nra, { decimals: 2 }), { cls: "data-table__cell--num" }));

    // Royalty (mineral only)
    if (t.type === "mineral") {
      tr.appendChild(_td(formatPercent(t.royalty), { cls: "data-table__cell--num" }));
    } else {
      tr.appendChild(_td("—", { cls: "data-table__cell--num data-table__cell--muted" }));
    }

    // Status pill (+ optional lease URL link + optional REG badge)
    const statusCell = document.createElement("td");
    statusCell.className = "data-table__cell--status";

    const pill = document.createElement("span");
    pill.className = _pillClassFor(t.status_category);
    pill.textContent = formatStatus(t.status_category);
    pill.title = t.status_raw || formatStatus(t.status_category);

    if (t.lease_url) {
      // Wrap the pill in an outbound link to county records
      const a = document.createElement("a");
      a.href = t.lease_url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "pill-link";
      a.title = "View lease document at okcountyrecords.com (opens in new tab)";
      a.appendChild(pill);
      statusCell.appendChild(a);
    } else {
      statusCell.appendChild(pill);
    }

    // Regulatory badge: shows the verbatim REGULATORY annotation from the
    // inventory (e.g. "Reign Reg", "BCE Mach Reg") next to the status pill.
    // Links to Oseberg filing when a URL is attached. The operator name is
    // intentionally visible — the inventory column carries the operator
    // leading the regulatory action, not just a generic flag.
    if (t.regulatory_status) {
      const badge = document.createElement(t.regulatory_url ? "a" : "span");
      badge.className = "reg-badge";
      badge.textContent = _smartTitleCase(t.regulatory_status);
      if (t.regulatory_url) {
        badge.href = t.regulatory_url;
        badge.target = "_blank";
        badge.rel = "noopener noreferrer";
        const arrow = document.createElement("span");
        arrow.className = "reg-badge__arrow";
        arrow.textContent = "↗";
        badge.appendChild(arrow);
      }
      badge.title = "OCC regulatory filing" + (t.regulatory_url
        ? " — Oseberg link (opens in new tab)"
        : "");
      statusCell.appendChild(badge);
    }
    tr.appendChild(statusCell);

    // Notes (free-form context from the inventory Notes column)
    if (t.notes) {
      tr.appendChild(_td(t.notes, { cls: "data-table__cell--notes" }));
    } else {
      tr.appendChild(_td("—", { cls: "data-table__cell--notes data-table__cell--muted" }));
    }

    // Asking (mineral + ORRI both carry sales_revenue per spec §4.3, §4.4).
    // Show the per-NRA rate as a small secondary line beneath the price so
    // buyers can compare tract-level economics at a glance.
    if (t.sales_revenue !== null && t.sales_revenue !== undefined) {
      const priceCell = document.createElement("td");
      priceCell.className = "data-table__cell--num";
      const priceMain = document.createElement("div");
      priceMain.textContent = formatCurrency(t.sales_revenue);
      priceCell.appendChild(priceMain);
      if (t.sales_per_nra !== null && t.sales_per_nra !== undefined) {
        const priceSub = document.createElement("div");
        priceSub.className = "data-table__cell--subline";
        priceSub.textContent = "$" + formatNumber(t.sales_per_nra, { decimals: 0 }) + "/NRA";
        priceCell.appendChild(priceSub);
      }
      tr.appendChild(priceCell);
    } else {
      tr.appendChild(_td("—", { cls: "data-table__cell--num data-table__cell--muted" }));
    }

    // Lease expiration
    if (t.lease_expiration === "HBP") {
      const span = document.createElement("span");
      span.className = "pill pill--hbp";
      span.textContent = "HBP";
      tr.appendChild(_td(span));
    } else if (t.lease_expiration) {
      tr.appendChild(_td(formatDate(t.lease_expiration)));
    } else {
      tr.appendChild(_td("—", { cls: "data-table__cell--muted" }));
    }

    return tr;
  }

  // -------------------------------------------------------------------------
  // Chart palette (matches the rest of the site's brand tokens)
  // -------------------------------------------------------------------------

  const CHART_COLORS = {
    maroon: "#9b2c31",
    maroonLight: "#c4636a",
    green: "#2f6e3f",
    greenLight: "#4f8a55",
    gray: "#798e8f",
    grayLight: "#c7c7c0",
    bg: "#ffffff",
    bgAlt: "#fafaf8",
    text: "#222222",
    textSecondary: "#54595f",
  };

  // Status -> color mapping (consistent with pill colors elsewhere on the site)
  const STATUS_COLORS = {
    HBP: CHART_COLORS.green,
    LEASED: CHART_COLORS.greenLight,
    NON_PRODUCING: CHART_COLORS.maroon,
    PENDING: CHART_COLORS.maroonLight,
    OPEN: CHART_COLORS.gray,
    OTHER: CHART_COLORS.grayLight,
  };

  function _aggregateBy(rows, keyFn, valueFn) {
    const out = new Map();
    rows.forEach((r) => {
      const k = keyFn(r);
      if (k === null || k === undefined) return;
      const v = valueFn(r);
      out.set(k, (out.get(k) || 0) + (v || 0));
    });
    return out;
  }

  async function initTracts() {
    const root = document.querySelector("[data-page='tracts']");
    if (!root) return;

    try {
      const [tractsDoc, metaDoc] = await Promise.all([
        loadJSON("data/tracts.json"),
        loadJSON("data/meta.json").catch(() => null),
      ]);
      const allTracts = tractsDoc.tracts || [];

      // Hold chart instances so we can update them on filter changes
      const charts = { status: null, county: null, asking: null };

      // Populate the county filter
      const counties = Array.from(new Set(allTracts.map((t) => t.county))).sort();
      const countySel = root.querySelector("select[data-filter='county']");
      counties.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        countySel.appendChild(opt);
      });

      // Populate the status filter
      const statuses = Array.from(
        new Set(allTracts.map((t) => t.status_category).filter(Boolean))
      ).sort();
      const statusSel = root.querySelector("select[data-filter='status']");
      statuses.forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s;
        opt.textContent = formatStatus(s);
        statusSel.appendChild(opt);
      });

      const state = {
        filters: { type: "", county: "", status: "", search: "" },
        sort: { key: "tract_id", dir: "asc" },
      };

      // Honor URL-driven filter prefills (e.g. tracts.html?county=Caddo).
      // This is how the Overview footprint map deep-links to a county view.
      const urlParams = new URLSearchParams(window.location.search);
      ["type", "county", "status", "search"].forEach((key) => {
        const value = urlParams.get(key);
        if (value === null) return;
        // Match case-insensitively against actual filter option values so
        // ?county=caddo works even though the option value is "Caddo".
        const input = root.querySelector(`[data-filter="${key}"]`);
        if (!input) return;
        let resolvedValue = value;
        if (input.tagName === "SELECT") {
          const match = Array.from(input.options).find(
            (o) => o.value.toLowerCase() === value.toLowerCase()
          );
          resolvedValue = match ? match.value : value;
        }
        input.value = resolvedValue;
        state.filters[key] = resolvedValue;
      });

      const filterInputs = root.querySelectorAll("[data-filter]");
      filterInputs.forEach((el) => {
        el.addEventListener("input", () => {
          state.filters[el.dataset.filter] = el.value;
          render();
        });
      });

      root.querySelectorAll("[data-sort]").forEach((th) => {
        th.addEventListener("click", () => {
          const key = th.dataset.sort;
          if (state.sort.key === key) {
            state.sort.dir = state.sort.dir === "asc" ? "desc" : "asc";
          } else {
            state.sort.key = key;
            state.sort.dir = "asc";
          }
          render();
        });
      });

      root.querySelector("[data-action='reset-filters']").addEventListener("click", () => {
        state.filters = { type: "", county: "", status: "", search: "" };
        filterInputs.forEach((el) => { el.value = ""; });
        render();
      });

      // CSV export: pulls from state.lastFilteredRows (set inside render()
      // on every filter change), so the file always reflects what the user
      // currently sees in the table.
      const downloadBtn = root.querySelector("[data-action='download-csv']");
      if (downloadBtn) {
        downloadBtn.addEventListener("click", () => {
          const rows = state.lastFilteredRows || allTracts;
          if (!rows.length) return;
          const csv = _buildCSV(
            TRACT_CSV_HEADERS,
            rows.map(_tractToCSVRow)
          );
          const stamp = _isoDateForFilename(
            metaDoc && metaDoc.generated_at
          );
          const filtered = rows.length !== allTracts.length;
          const filename =
            "WAB-Package-1.0-tracts-" +
            (filtered ? "filtered-" : "") +
            stamp +
            ".csv";
          _triggerDownload(filename, csv, "text/csv");
        });
      }

      function _updateTractCharts(rows) {
        if (typeof window.Chart === "undefined") return;

        // --- Status donut: NRA aggregated by status_category ---
        // Ordered for visual stacking (HBP/LEASED first, then maroon group, then gray)
        const STATUS_ORDER = ["HBP", "LEASED", "NON_PRODUCING", "PENDING", "OPEN", "OTHER"];
        const statusBuckets = _aggregateBy(rows, (t) => t.status_category, (t) => t.nra || 0);
        const statusLabels = [];
        const statusData = [];
        const statusColors = [];
        STATUS_ORDER.forEach((s) => {
          if (statusBuckets.has(s) && statusBuckets.get(s) > 0) {
            statusLabels.push(formatStatus(s));
            statusData.push(Number(statusBuckets.get(s).toFixed(2)));
            statusColors.push(STATUS_COLORS[s] || CHART_COLORS.grayLight);
          }
        });
        const totalNRA = rows.reduce((s, t) => s + (t.nra || 0), 0);
        _setText(root, "status-total-nra", formatNumber(totalNRA, { decimals: 1 }));

        const statusCanvas = root.querySelector("#chart-status");
        if (statusCanvas) {
          if (charts.status) {
            charts.status.data.labels = statusLabels;
            charts.status.data.datasets[0].data = statusData;
            charts.status.data.datasets[0].backgroundColor = statusColors;
            charts.status.update();
          } else {
            charts.status = new window.Chart(statusCanvas, {
              type: "doughnut",
              data: {
                labels: statusLabels,
                datasets: [{
                  data: statusData,
                  backgroundColor: statusColors,
                  borderColor: CHART_COLORS.bg,
                  borderWidth: 2,
                }],
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "62%",
                plugins: {
                  legend: {
                    position: "bottom",
                    labels: {
                      font: { family: "Roboto, sans-serif", size: 11 },
                      color: CHART_COLORS.textSecondary,
                      boxWidth: 10,
                      boxHeight: 10,
                      padding: 8,
                    },
                  },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => `${ctx.label}: ${formatNumber(ctx.parsed, { decimals: 1 })} NRA`,
                    },
                  },
                },
              },
            });
          }
        }

        // --- County horizontal bar: NRA by county, labelled with section count ---
        // Sections per county = count of unique STRs touching a county.
        const sectionsByCounty = new Map();
        {
          const seen = new Map();
          rows.forEach((t) => {
            if (!seen.has(t.county)) seen.set(t.county, new Set());
            seen.get(t.county).add(t.str);
          });
          seen.forEach((set, county) => sectionsByCounty.set(county, set.size));
        }
        const countyBuckets = _aggregateBy(rows, (t) => t.county, (t) => t.nra || 0);
        const countyEntries = Array.from(countyBuckets.entries())
          .sort((a, b) => b[1] - a[1]);
        const countyLabels = countyEntries.map(([c]) => {
          const sec = sectionsByCounty.get(c) || 0;
          return `${c} · ${sec} sec`;
        });
        const countyData = countyEntries.map(([, nra]) => Number(nra.toFixed(2)));

        const countyCanvas = root.querySelector("#chart-county");
        if (countyCanvas) {
          if (charts.county) {
            charts.county.data.labels = countyLabels;
            charts.county.data.datasets[0].data = countyData;
            charts.county.update();
          } else {
            charts.county = new window.Chart(countyCanvas, {
              type: "bar",
              data: {
                labels: countyLabels,
                datasets: [{
                  data: countyData,
                  backgroundColor: CHART_COLORS.maroon,
                  borderColor: CHART_COLORS.maroon,
                  borderWidth: 0,
                }],
              },
              options: {
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => `${formatNumber(ctx.parsed.x, { decimals: 1 })} NRA`,
                    },
                  },
                },
                scales: {
                  x: {
                    grid: { color: "#e5e5e0", drawBorder: false },
                    ticks: {
                      font: { family: "Roboto, sans-serif", size: 10 },
                      color: CHART_COLORS.textSecondary,
                    },
                  },
                  y: {
                    grid: { display: false, drawBorder: false },
                    ticks: {
                      font: { family: "Roboto, sans-serif", size: 11 },
                      color: CHART_COLORS.text,
                    },
                  },
                },
              },
            });
          }
        }

        // --- Top 10 mineral deals by asking $ (horizontal bar) ---
        const top10Mineral = rows
          .filter((t) => t.type === "mineral" && t.sales_revenue)
          .sort((a, b) => b.sales_revenue - a.sales_revenue)
          .slice(0, 10);
        const top10Labels = top10Mineral.map((t) => `${t.deal_name} (${t.tract_id})`);
        const top10Data = top10Mineral.map((t) => t.sales_revenue);

        const askingCanvas = root.querySelector("#chart-asking");
        if (askingCanvas) {
          if (charts.asking) {
            charts.asking.data.labels = top10Labels;
            charts.asking.data.datasets[0].data = top10Data;
            charts.asking.update();
          } else {
            charts.asking = new window.Chart(askingCanvas, {
              type: "bar",
              data: {
                labels: top10Labels,
                datasets: [{
                  data: top10Data,
                  backgroundColor: CHART_COLORS.maroon,
                  borderWidth: 0,
                }],
              },
              options: {
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => formatCurrency(ctx.parsed.x),
                    },
                  },
                },
                scales: {
                  x: {
                    grid: { color: "#e5e5e0", drawBorder: false },
                    ticks: {
                      font: { family: "Roboto, sans-serif", size: 10 },
                      color: CHART_COLORS.textSecondary,
                      callback: (v) => formatCurrency(v, { compact: true }),
                    },
                  },
                  y: {
                    grid: { display: false, drawBorder: false },
                    ticks: {
                      font: { family: "Roboto, sans-serif", size: 10 },
                      color: CHART_COLORS.text,
                      autoSkip: false,
                    },
                  },
                },
              },
            });
          }
        }
      }

      function render() {
        // Apply filters
        const f = state.filters;
        const q = (f.search || "").trim().toLowerCase();
        const rows = allTracts.filter((t) => {
          if (f.type && t.type !== f.type) return false;
          if (f.county && t.county !== f.county) return false;
          if (f.status && t.status_category !== f.status) return false;
          if (q) {
            const haystack = [t.tract_id, t.county, t.str, t.deal_name, t.status_raw]
              .filter(Boolean).join(" ").toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });

        // Update orientation charts to reflect the filtered subset
        _updateTractCharts(rows);

        // Sort
        rows.sort((a, b) => _compareTracts(a, b, state.sort.key, state.sort.dir));

        // Stash the filtered+sorted rows so the CSV download handler can
        // emit exactly what the user is looking at in the table.
        state.lastFilteredRows = rows;

        // Render tbody
        const tbody = root.querySelector("[data-tract-rows]");
        while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
        rows.forEach((t) => tbody.appendChild(_renderTractRow(t)));

        // Result count
        _setText(root, "result-count",
          rows.length === allTracts.length
            ? formatNumber(allTracts.length)
            : `${formatNumber(rows.length)} of ${formatNumber(allTracts.length)}`
        );

        // Download-button count hint + enable/disable state
        _setText(
          root,
          "download-count",
          rows.length > 0 ? "(" + formatNumber(rows.length) + ")" : ""
        );
        const dlBtn = root.querySelector("[data-action='download-csv']");
        if (dlBtn) dlBtn.disabled = rows.length === 0;

        // Sort indicators
        root.querySelectorAll("[data-sort]").forEach((th) => {
          th.classList.remove("is-sorted-asc", "is-sorted-desc");
          if (th.dataset.sort === state.sort.key) {
            th.classList.add(state.sort.dir === "asc" ? "is-sorted-asc" : "is-sorted-desc");
          }
        });

        // Empty state
        const empty = root.querySelector("[data-text='empty-state']");
        if (empty) {
          empty.hidden = rows.length !== 0;
        }
      }

      render();

      // Footer metadata
      if (metaDoc) {
        _setText(root, "data-asof", formatDate(metaDoc.generated_at || ""));
        _setText(root, "inventory-file", metaDoc.inventory_file || "—");
        _setText(root, "oseberg-folder", metaDoc.oseberg_folder || "—");
      }
    } catch (err) {
      renderError(root, err);
    }
  }

  // -------------------------------------------------------------------------
  // Tract detail page bootstrap
  // -------------------------------------------------------------------------

  function _lockIcon() {
    // Tiny lock svg for "requires login" badges next to Oseberg URLs
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "lock-icon");
    svg.setAttribute("viewBox", "0 0 10 12");
    svg.setAttribute("aria-label", "Login required");
    const path = document.createElementNS(NS, "path");
    path.setAttribute(
      "d",
      "M2 5V3.5a3 3 0 0 1 6 0V5h1v7H1V5h1Zm1 0h4V3.5a2 2 0 1 0-4 0V5Z"
    );
    svg.appendChild(path);
    return svg;
  }

  function _extArrow() {
    const span = document.createElement("span");
    span.className = "ext-arrow";
    span.textContent = "↗";
    return span;
  }

  function _link(text, href, opts = {}) {
    if (!href) {
      const span = document.createElement("span");
      span.textContent = text;
      return span;
    }
    const a = document.createElement("a");
    a.href = href;
    a.textContent = text;
    if (opts.external) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.appendChild(_extArrow());
    }
    if (opts.requiresLogin) {
      a.appendChild(_lockIcon());
    }
    return a;
  }

  function _makeMetric(value, label) {
    const wrap = document.createElement("div");
    wrap.className = "metric";
    const v = document.createElement("span");
    v.className = "metric__value";
    if (value instanceof Node) {
      v.appendChild(value);
    } else {
      v.textContent = value;
    }
    wrap.appendChild(v);
    const l = document.createElement("span");
    l.className = "metric__label";
    l.textContent = label;
    wrap.appendChild(l);
    return wrap;
  }

  function _statusPill(category, rawTitle) {
    const span = document.createElement("span");
    span.className = "pill pill--" + String(category || "").toLowerCase().replace(/_/g, "-");
    span.textContent = formatStatus(category);
    if (rawTitle) span.title = rawTitle;
    return span;
  }

  // Build a generic table given headers + rows of cells
  function _buildTable(headers, rowDataList) {
    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    const table = document.createElement("table");
    table.className = "data-table";
    const thead = document.createElement("thead");
    const trH = document.createElement("tr");
    headers.forEach((h) => {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = h.label;
      if (h.numeric) th.classList.add("data-table__th--num");
      trH.appendChild(th);
    });
    thead.appendChild(trH);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    rowDataList.forEach((cells) => {
      const tr = document.createElement("tr");
      cells.forEach((cell) => {
        const td = document.createElement("td");
        if (cell && cell.cls) td.className = cell.cls;
        const content = cell && cell.content !== undefined ? cell.content : cell;
        if (content instanceof Node) {
          td.appendChild(content);
        } else {
          td.textContent = content === null || content === undefined ? "—" : String(content);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  // Replace contents of an element safely
  function _replaceContent(host, nodeOrNodes) {
    while (host.firstChild) host.removeChild(host.firstChild);
    if (Array.isArray(nodeOrNodes)) {
      nodeOrNodes.forEach((n) => host.appendChild(n));
    } else if (nodeOrNodes) {
      host.appendChild(nodeOrNodes);
    }
  }

  function _emptyMessage(text) {
    const p = document.createElement("p");
    p.className = "activity-section__empty";
    p.textContent = text;
    return p;
  }

  function _setCount(root, key, count) {
    const el = root.querySelector(`[data-count='${key}']`);
    if (el) el.textContent = formatNumber(count);
  }

  function _renderTractHeader(root, tract) {
    const isMineral = tract.type === "mineral";
    const eyebrow = `Tract · ${tract.tract_id}`;
    const title = isMineral
      ? `${tract.deal_name} · ${tract.str}`
      : `ORRI Grant · ${tract.str}`;
    _setText(root, "tract-eyebrow", eyebrow);
    _setText(root, "tract-title", title);
    _setText(
      root,
      "tract-subtitle",
      `${tract.county} County, Township-Range ${tract.township_range}`
    );
    document.title = `${tract.tract_id} · ${title} — WAB Package 1.0`;
  }

  function _renderTractSummary(root, tract) {
    const host = root.querySelector("[data-tract-summary]");
    if (!host) return;
    _replaceContent(host, []);

    const metrics = [];
    metrics.push(_makeMetric(tract.county, "County"));
    metrics.push(_makeMetric(tract.str, "STR"));

    if (tract.type === "mineral") {
      metrics.push(
        _makeMetric(formatNumber(tract.nma, { decimals: 2 }), "NMA")
      );
      metrics.push(
        _makeMetric(formatNumber(tract.nra, { decimals: 2 }), "NRA")
      );
      metrics.push(
        _makeMetric(formatPercent(tract.royalty), "Royalty")
      );
      metrics.push(_makeMetric(_statusPill(tract.status_category, tract.status_raw), "Status"));
      if (tract.lease_expiration) {
        metrics.push(
          _makeMetric(
            tract.lease_expiration === "HBP"
              ? _statusPill("HBP", "HBP")
              : formatDate(tract.lease_expiration),
            "Lease exp."
          )
        );
      }
      if (tract.sales_revenue) {
        metrics.push(
          _makeMetric(formatCurrency(tract.sales_revenue), "Price")
        );
      }
      if (tract.sales_per_nra !== null && tract.sales_per_nra !== undefined) {
        metrics.push(
          _makeMetric("$" + formatNumber(tract.sales_per_nra, { decimals: 0 }), "$/NRA")
        );
      }
    } else {
      metrics.push(_makeMetric(formatNumber(tract.nra, { decimals: 2 }), "NRA"));
      metrics.push(_makeMetric(_statusPill(tract.status_category, tract.status_raw), "Status"));
      const dolDisplay =
        tract.date_of_lease === "HBP"
          ? _statusPill("HBP", "HBP")
          : tract.date_of_lease
          ? formatDate(tract.date_of_lease)
          : "—";
      metrics.push(_makeMetric(dolDisplay, "Date of lease"));
      const expDisplay =
        tract.lease_expiration === "HBP"
          ? _statusPill("HBP", "HBP")
          : tract.lease_expiration
          ? formatDate(tract.lease_expiration)
          : "—";
      metrics.push(_makeMetric(expDisplay, "Lease expiration"));
      if (tract.sales_revenue) {
        metrics.push(_makeMetric(formatCurrency(tract.sales_revenue), "Price"));
      }
      if (tract.sales_per_nra !== null && tract.sales_per_nra !== undefined) {
        metrics.push(
          _makeMetric("$" + formatNumber(tract.sales_per_nra, { decimals: 0 }), "$/NRA")
        );
      }
    }

    metrics.forEach((m) => host.appendChild(m));
  }

  function _renderRegulatoryCard(root, tract) {
    const section = root.querySelector("[data-regulatory-section]");
    const card = root.querySelector("[data-regulatory-card]");
    if (!section || !card) return;
    _replaceContent(card, []);

    const hasLeaseUrl = !!tract.lease_url;
    const hasReg = !!tract.regulatory_status;
    const hasNotes = !!tract.notes;
    if (!hasLeaseUrl && !hasReg && !hasNotes) {
      section.hidden = true;
      return;
    }
    section.hidden = false;

    const addRow = (labelText, valueNode) => {
      const dt = document.createElement("dt");
      dt.textContent = labelText;
      card.appendChild(dt);
      const dd = document.createElement("dd");
      if (valueNode instanceof Node) dd.appendChild(valueNode);
      else dd.textContent = valueNode;
      card.appendChild(dd);
    };

    if (hasLeaseUrl) {
      addRow("Lease document", _link("View at okcountyrecords.com", tract.lease_url, { external: true }));
    }
    if (hasReg) {
      const regDisplay = _smartTitleCase(tract.regulatory_status);
      let regNode;
      if (tract.regulatory_url) {
        regNode = document.createElement("span");
        regNode.appendChild(document.createTextNode(regDisplay + " · "));
        regNode.appendChild(_link("View Oseberg filing", tract.regulatory_url, { external: true }));
      } else {
        regNode = document.createTextNode(regDisplay);
      }
      addRow("Regulatory", regNode);
    }
    if (hasNotes) {
      addRow("Notes", tract.notes);
    }
  }

  function _renderCrossLinks(root, currentTract, allTracts) {
    const section = root.querySelector("[data-cross-links-section]");
    const list = root.querySelector("[data-cross-link-list]");
    if (!section || !list) return;

    const sameSection = allTracts.filter(
      (t) => t.str === currentTract.str && t.tract_id !== currentTract.tract_id
    );

    if (sameSection.length === 0) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    _replaceContent(list, []);
    sameSection.forEach((t) => {
      const li = document.createElement("li");
      const idCell = document.createElement("span");
      idCell.className = "cross-link-list__id";
      const a = document.createElement("a");
      a.href = "tract.html?id=" + encodeURIComponent(t.tract_id);
      a.textContent = t.tract_id;
      idCell.appendChild(a);
      li.appendChild(idCell);

      const detail = document.createElement("span");
      detail.className = "cross-link-list__detail";
      if (t.type === "mineral") {
        detail.textContent = `${t.deal_name} · Mineral · ${formatStatus(t.status_category)}`;
      } else {
        detail.textContent = `ORRI · ${formatStatus(t.status_category)}`;
      }
      li.appendChild(detail);
      list.appendChild(li);
    });
  }

  // ---- Activity renderers ----

  function _renderWells(root, wells) {
    const host = root.querySelector("[data-activity='wells']");
    _setCount(root, "wells", wells.length);
    if (!wells.length) {
      _replaceContent(host, _emptyMessage("No wells in this section in the current Oseberg export."));
      return;
    }
    const headers = [
      { label: "API" }, { label: "Well name" }, { label: "Operator" },
      { label: "Profile" }, { label: "Status" }, { label: "Sections" },
      { label: "Spud date" },
    ];
    const rows = wells.map((w) => {
      const apiCell = _link(w.well_id, w.oseberg_url, { external: !!w.oseberg_url });
      return [
        { content: apiCell, cls: "data-table__cell--id" },
        w.well_name || "—",
        w.operator || "—",
        w.wellbore_profile || "—",
        w.well_status || "—",
        (w.sections || []).join(", ") || "—",
        formatDate(w.spud_date),
      ];
    });
    _replaceContent(host, _buildTable(headers, rows));
  }

  function _renderPermits(root, permits) {
    const host = root.querySelector("[data-activity='permits']");
    _setCount(root, "permits", permits.length);
    if (!permits.length) {
      _replaceContent(host, _emptyMessage("No permits in this section in the current Oseberg export."));
      return;
    }
    const headers = [
      { label: "Permit #" }, { label: "Filed" }, { label: "Type" },
      { label: "Operator" }, { label: "Status" }, { label: "Source" },
    ];
    const rows = permits.map((p) => [
      p.permit_number || "—",
      formatDate(p.permit_date),
      p.permit_type || "—",
      p.operator || "—",
      p.approval_status || "—",
      p.source || "—",
    ]);
    _replaceContent(host, _buildTable(headers, rows));
  }

  function _renderCompletions(root, completions) {
    const host = root.querySelector("[data-activity='completions']");
    _setCount(root, "completions", completions.length);
    if (!completions.length) {
      _replaceContent(host, _emptyMessage("No completions in this section in the current Oseberg export."));
      return;
    }
    const headers = [
      { label: "API" }, { label: "Completion date" }, { label: "Type" },
      { label: "Formation" }, { label: "IP oil (BOPD)", numeric: true },
      { label: "IP gas (MCFPD)", numeric: true }, { label: "Lateral (ft)", numeric: true },
      { label: "Operator" },
    ];
    const rows = completions.map((c) => {
      const apiCell = _link(c.well_id || "—", c.oseberg_url, { external: !!c.oseberg_url });
      return [
        { content: apiCell, cls: "data-table__cell--id" },
        formatDate(c.completion_date || c.effective_date),
        c.completion_type || "—",
        c.formation || "—",
        { content: formatNumber(c.ip_oil_bopd, { decimals: 0 }), cls: "data-table__cell--num" },
        { content: formatNumber(c.ip_gas_mcfpd, { decimals: 0 }), cls: "data-table__cell--num" },
        { content: formatNumber(c.lateral_length_ft, { decimals: 0 }), cls: "data-table__cell--num" },
        c.operator || "—",
      ];
    });
    _replaceContent(host, _buildTable(headers, rows));
  }

  function _renderProductionCard(rec) {
    const card = document.createElement("div");
    card.className = "production-card";

    const header = document.createElement("div");
    header.className = "production-card__header";
    const titleWrap = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "production-card__title";
    title.textContent = rec.lease_name || rec.production_id || "(Unnamed lease)";
    titleWrap.appendChild(title);
    const op = document.createElement("div");
    op.className = "production-card__operator";
    op.textContent = rec.operator || "—";
    titleWrap.appendChild(op);
    header.appendChild(titleWrap);
    if (rec.is_active) {
      header.appendChild(_statusPill("HBP", "Active producer"));
    } else {
      header.appendChild(_statusPill("OTHER", "Inactive / stale"));
    }
    card.appendChild(header);

    // Big-number block: cumulative oil and cumulative gas
    const big = document.createElement("div");
    big.className = "production-card__big";
    const _makeBig = (val, label) => {
      const w = document.createElement("div");
      const v = document.createElement("span");
      v.className = "production-card__big-value";
      v.textContent = val;
      w.appendChild(v);
      const l = document.createElement("span");
      l.className = "production-card__big-label";
      l.textContent = label;
      w.appendChild(l);
      return w;
    };
    big.appendChild(_makeBig(formatNumber(rec.cumulative_oil_bbl, { decimals: 0 }), "Cumulative oil (bbl)"));
    big.appendChild(_makeBig(formatNumber(rec.cumulative_gas_mcf, { decimals: 0 }), "Cumulative gas (Mcf)"));
    card.appendChild(big);

    // Supporting rows
    const rows = document.createElement("dl");
    rows.className = "production-card__rows";
    const _row = (label, value) => {
      const r = document.createElement("div");
      r.className = "production-card__row";
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      if (value instanceof Node) dd.appendChild(value);
      else dd.textContent = value;
      r.appendChild(dt);
      r.appendChild(dd);
      return r;
    };
    rows.appendChild(_row("Last month oil / gas",
      `${formatNumber(rec.last_month_oil_bopm, { decimals: 0 })} BOPM · ${formatNumber(rec.last_month_gas_mcfpm, { decimals: 0 })} MCFPM`));
    rows.appendChild(_row("12-mo avg oil / gas",
      `${formatNumber(rec.avg_last_12_month_oil_bopm, { decimals: 0 })} BOPM · ${formatNumber(rec.avg_last_12_month_gas_mcfpm, { decimals: 0 })} MCFPM`));
    rows.appendChild(_row("Producing since",
      `${formatDate(rec.first_prod_date)} · ${rec.number_of_months_producing || "—"} months`));
    rows.appendChild(_row("Last production", formatDate(rec.last_prod_date)));
    if (rec.decline_rate_oil !== null && rec.decline_rate_oil !== undefined) {
      rows.appendChild(_row("Decline rate (oil)", formatPercent(rec.decline_rate_oil)));
    }
    if (rec.lateral_length_sum_ft) {
      rows.appendChild(_row("Lateral length (sum)",
        `${formatNumber(rec.lateral_length_sum_ft, { decimals: 0 })} ft`));
    }
    if (rec.gross_acres) {
      rows.appendChild(_row("Gross acres", formatNumber(rec.gross_acres, { decimals: 1 })));
    }
    if (rec.reservoir_name) {
      rows.appendChild(_row("Reservoir", rec.reservoir_name));
    }
    card.appendChild(rows);
    return card;
  }

  function _renderProduction(root, production) {
    const host = root.querySelector("[data-activity='production']");
    _setCount(root, "production", production.length);
    if (!production.length) {
      _replaceContent(host, _emptyMessage("No production records touching this section in the current Oseberg export."));
      return;
    }
    const grid = document.createElement("div");
    grid.className = "production-cards";
    production.forEach((rec) => grid.appendChild(_renderProductionCard(rec)));
    _replaceContent(host, grid);
  }

  function _renderLeasing(root, leases) {
    const host = root.querySelector("[data-activity='leasing']");
    _setCount(root, "leasing", leases.length);
    if (!leases.length) {
      _replaceContent(host, _emptyMessage("No recent recorded leases touching this section."));
      return;
    }
    const SHOW_INITIAL = 10;
    let expanded = false;

    const buildTable = () => {
      const visible = expanded ? leases : leases.slice(0, SHOW_INITIAL);
      const headers = [
        { label: "Recorded" }, { label: "Lessor" }, { label: "Lessee" },
        { label: "Royalty", numeric: true }, { label: "Term (yrs)", numeric: true },
        { label: "Source" },
      ];
      const rows = visible.map((l) => {
        const sourceCell = l.oseberg_url
          ? _link("OK Co. Records", l.oseberg_url, { external: true })
          : "—";
        return [
          formatDate(l.recording_date),
          l.lessor || "—",
          l.lessee || "—",
          { content: formatPercent(l.royalty), cls: "data-table__cell--num" },
          { content: formatNumber(l.term_years, { decimals: 1 }), cls: "data-table__cell--num" },
          sourceCell,
        ];
      });
      return _buildTable(headers, rows);
    };

    const render = () => {
      const nodes = [buildTable()];
      if (leases.length > SHOW_INITIAL) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "activity-section__show-all";
        btn.textContent = expanded
          ? `Show first ${SHOW_INITIAL} only`
          : `Show all ${leases.length} →`;
        btn.addEventListener("click", () => {
          expanded = !expanded;
          render();
        });
        nodes.push(btn);
      }
      _replaceContent(host, nodes);
    };
    render();
  }

  function _renderRegulatory(root, actions) {
    const host = root.querySelector("[data-activity='regulatory']");
    _setCount(root, "regulatory", actions.length);
    if (!actions.length) {
      _replaceContent(host, _emptyMessage("No regulatory activity touching this section."));
      return;
    }
    const headers = [
      { label: "Type" }, { label: "Filed" }, { label: "Cause #" },
      { label: "Applicant" }, { label: "Summary" },
    ];
    const rows = actions.map((a) => {
      const typePill = document.createElement("span");
      typePill.className = "pill pill--" + (
        a.type === "POOLING_ORDER" || a.type === "SPACING_ORDER" ? "hbp" :
        a.type === "POOLING_APPLICATION" || a.type === "SPACING_APPLICATION" ? "pending" :
        a.type === "LOCATION_EXCEPTION" ? "non-producing" :
        "other"
      );
      typePill.textContent = formatRegulatoryType(a.type);
      let causeContent = a.cause_number || "—";
      if (a.oseberg_url) {
        causeContent = _link(a.cause_number || "link",
          a.oseberg_url, { external: true, requiresLogin: !!a.oseberg_url_requires_login });
      }
      return [
        typePill,
        formatDate(a.filing_date),
        causeContent,
        a.applicant || "—",
        a.summary || "—",
      ];
    });
    _replaceContent(host, _buildTable(headers, rows));
  }

  function formatRegulatoryType(t) {
    if (!t) return "—";
    return t.replace(/_/g, " ")
            .toLowerCase()
            .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  async function initTract() {
    const root = document.querySelector("[data-page='tract']");
    if (!root) return;

    const tractId = new URLSearchParams(window.location.search).get("id");
    if (!tractId) {
      renderError(root, new Error("No tract ID in URL. Use tract.html?id=Min001 (for example)."));
      return;
    }

    try {
      const [
        tractsDoc, wellsDoc, permitsDoc, completionsDoc,
        productionDoc, leasingDoc, regulatoryDoc, metaDoc,
      ] = await Promise.all([
        loadJSON("data/tracts.json"),
        loadJSON("data/wells.json"),
        loadJSON("data/permits.json"),
        loadJSON("data/completions.json"),
        loadJSON("data/production.json"),
        loadJSON("data/leasing.json"),
        loadJSON("data/regulatory.json"),
        loadJSON("data/meta.json").catch(() => null),
      ]);

      const allTracts = tractsDoc.tracts || [];
      const tract = allTracts.find((t) => t.tract_id === tractId);
      if (!tract) {
        renderError(root, new Error(`Tract ${tractId} not found in the data.`));
        return;
      }

      _renderTractHeader(root, tract);
      _renderTractSummary(root, tract);
      _renderRegulatoryCard(root, tract);
      _renderCrossLinks(root, tract, allTracts);

      // Filter each activity stream to this tract
      const matchTo = (xs) => xs.filter((x) =>
        Array.isArray(x.matched_tract_ids) && x.matched_tract_ids.includes(tractId)
      );

      _renderWells(root, matchTo(wellsDoc.wells || []));
      _renderPermits(root, matchTo(permitsDoc.permits || []));
      _renderCompletions(root, matchTo(completionsDoc.completions || []));
      _renderProduction(root, matchTo(productionDoc.production || []));
      _renderLeasing(root, matchTo(leasingDoc.leases || []));
      _renderRegulatory(root, matchTo(regulatoryDoc.actions || []));

      // Footer metadata
      if (metaDoc) {
        _setText(root, "data-asof", formatDate(metaDoc.generated_at || ""));
        _setText(root, "inventory-file", metaDoc.inventory_file || "—");
        _setText(root, "oseberg-folder", metaDoc.oseberg_folder || "—");
      }
    } catch (err) {
      renderError(root, err);
    }
  }

  // -------------------------------------------------------------------------
  // Activity page bootstrap
  // -------------------------------------------------------------------------

  // Convert a lease record into a unified activity row
  function _leaseToActivity(l) {
    return {
      activity_id: l.lease_id,
      activity_date: l.recording_date || l.instrument_date || "",
      type: "LEASE",
      type_display: "Lease",
      county: l.county,
      sections: l.sections || [],
      sections_str: (l.sections || []).join(", "),
      parties: [l.lessor, l.lessee].filter(Boolean).join(" → ") || "—",
      summary: l.instrument_type || l.classification || "Lease",
      matched_tract_ids: l.matched_tract_ids || [],
      affects_owned: !!l.affects_owned_tracts,
      url: l.oseberg_url,
      url_label: "OK County Records",
      requires_login: false,
    };
  }

  // Convert a regulatory record into a unified activity row
  function _regToActivity(a) {
    return {
      activity_id: a.action_id,
      activity_date: a.filing_date || a.effective_date || "",
      type: a.type,
      type_display: formatRegulatoryType(a.type),
      county: a.county,
      sections: a.sections || [],
      sections_str: (a.sections || []).join(", "),
      parties: a.applicant || "—",
      summary: a.summary || "—",
      matched_tract_ids: a.matched_tract_ids || [],
      affects_owned: !!a.affects_owned_tracts,
      url: a.oseberg_url,
      url_label: a.cause_number || "view",
      requires_login: !!a.oseberg_url_requires_login,
    };
  }

  function _activityTypePillClass(type) {
    switch (type) {
      case "LEASE":
        return "pill pill--open";  // neutral gray
      case "POOLING_APPLICATION":
      case "SPACING_APPLICATION":
        return "pill pill--pending";  // maroon
      case "POOLING_ORDER":
      case "SPACING_ORDER":
        return "pill pill--hbp";  // green
      case "LOCATION_EXCEPTION":
        return "pill pill--non-producing";  // maroon
      default:
        return "pill pill--other";
    }
  }

  function _activityRow(item) {
    const tr = document.createElement("tr");

    tr.appendChild(_td(formatDate(item.activity_date)));

    const typeCell = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = _activityTypePillClass(item.type);
    pill.textContent = item.type_display;
    typeCell.appendChild(pill);
    tr.appendChild(typeCell);

    tr.appendChild(_td(item.county));
    tr.appendChild(_td(item.sections_str || "—", { cls: "data-table__cell--str" }));
    tr.appendChild(_td(item.parties));
    tr.appendChild(_td(item.summary));

    // Tracts affected
    if (item.matched_tract_ids && item.matched_tract_ids.length > 0) {
      const td = document.createElement("td");
      item.matched_tract_ids.forEach((tid, idx) => {
        if (idx > 0) td.appendChild(document.createTextNode(", "));
        const a = document.createElement("a");
        a.href = "tract.html?id=" + encodeURIComponent(tid);
        a.textContent = tid;
        a.className = "tract-link";
        td.appendChild(a);
      });
      tr.appendChild(td);
    } else {
      tr.appendChild(_td("—", { cls: "data-table__cell--muted" }));
    }

    // Source link
    if (item.url) {
      const sourceCell = document.createElement("td");
      sourceCell.appendChild(
        _link(item.url_label, item.url, {
          external: true,
          requiresLogin: item.requires_login,
        })
      );
      tr.appendChild(sourceCell);
    } else {
      tr.appendChild(_td("—", { cls: "data-table__cell--muted" }));
    }

    return tr;
  }

  function _compareActivity(a, b, key, dir) {
    const av = a[key];
    const bv = b[key];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    const cmp = String(av).toLowerCase().localeCompare(String(bv).toLowerCase());
    return dir === "asc" ? cmp : -cmp;
  }

  async function initActivity() {
    const root = document.querySelector("[data-page='activity']");
    if (!root) return;

    try {
      const [leasingDoc, regDoc, metaDoc] = await Promise.all([
        loadJSON("data/leasing.json"),
        loadJSON("data/regulatory.json"),
        loadJSON("data/meta.json").catch(() => null),
      ]);

      // Owned-affecting items only by default. (leasing.json IS already
      // owned-affecting; regulatory.json contains all WAB regulatory and
      // we filter by affects_owned_tracts.)
      const ownedLeases = (leasingDoc.leases || []).map(_leaseToActivity);
      const ownedReg = (regDoc.actions || [])
        .filter((a) => a.affects_owned_tracts)
        .map(_regToActivity);
      const ownedItems = ownedLeases.concat(ownedReg);

      // Market items get lazy-loaded only when the user toggles them on.
      let marketLeases = null;          // null = not yet loaded
      let marketReg = null;
      const marketReg_unfiltered = (regDoc.actions || [])
        .filter((a) => !a.affects_owned_tracts)
        .map(_regToActivity);

      const state = {
        filters: { type: "", county: "", search: "", market: false },
        sort: { key: "activity_date", dir: "desc" },
      };

      // Build the union of counties present (across all loaded data)
      const populateCounties = () => {
        const sel = root.querySelector("select[data-filter='county']");
        // Clear existing (keep "All")
        Array.from(sel.querySelectorAll("option")).forEach((opt, idx) => {
          if (idx > 0) sel.removeChild(opt);
        });
        const collect = [];
        ownedItems.forEach((i) => collect.push(i.county));
        if (marketLeases) marketLeases.forEach((i) => collect.push(i.county));
        if (marketReg_unfiltered.length && state.filters.market) {
          marketReg_unfiltered.forEach((i) => collect.push(i.county));
        }
        const counties = Array.from(new Set(collect.filter(Boolean))).sort();
        counties.forEach((c) => {
          const opt = document.createElement("option");
          opt.value = c;
          opt.textContent = c;
          sel.appendChild(opt);
        });
      };
      populateCounties();

      const filterInputs = root.querySelectorAll("[data-filter]");
      filterInputs.forEach((el) => {
        const ev = el.type === "checkbox" ? "change" : "input";
        el.addEventListener(ev, async () => {
          if (el.dataset.filter === "market") {
            state.filters.market = el.checked;
            if (state.filters.market && !marketLeases) {
              const note = root.querySelector("[data-loading-note]");
              note.hidden = false;
              try {
                const marketDoc = await loadJSON("data/leasing_market.json");
                marketLeases = (marketDoc.leases || [])
                  .filter((l) => !l.affects_owned_tracts)   // owned ones are already in ownedItems
                  .map(_leaseToActivity);
                marketReg = marketReg_unfiltered;
                populateCounties();
              } catch (err) {
                renderError(root, err);
                return;
              } finally {
                note.hidden = true;
              }
            }
          } else {
            state.filters[el.dataset.filter] = el.value;
          }
          render();
        });
      });

      root.querySelectorAll("[data-sort]").forEach((th) => {
        th.addEventListener("click", () => {
          const key = th.dataset.sort;
          if (state.sort.key === key) {
            state.sort.dir = state.sort.dir === "asc" ? "desc" : "asc";
          } else {
            state.sort.key = key;
            state.sort.dir = key === "activity_date" ? "desc" : "asc";
          }
          render();
        });
      });

      root.querySelector("[data-action='reset-filters']").addEventListener("click", () => {
        state.filters = { type: "", county: "", search: "", market: false };
        filterInputs.forEach((el) => {
          if (el.type === "checkbox") el.checked = false;
          else el.value = "";
        });
        render();
      });

      function render() {
        // Assemble the active dataset
        let items = ownedItems.slice();
        if (state.filters.market) {
          if (marketLeases) items = items.concat(marketLeases);
          if (marketReg) items = items.concat(marketReg);
        }

        // Apply filters
        const f = state.filters;
        const q = (f.search || "").trim().toLowerCase();
        const rows = items.filter((it) => {
          if (f.type && it.type !== f.type) return false;
          if (f.county && it.county !== f.county) return false;
          if (q) {
            const haystack = [
              it.activity_date, it.type_display, it.county, it.sections_str,
              it.parties, it.summary, (it.matched_tract_ids || []).join(" "),
            ].filter(Boolean).join(" ").toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });

        // Sort
        rows.sort((a, b) => _compareActivity(a, b, state.sort.key, state.sort.dir));

        // Render tbody
        const tbody = root.querySelector("[data-activity-rows]");
        while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
        rows.forEach((it) => tbody.appendChild(_activityRow(it)));

        // Count
        const total = items.length;
        _setText(
          root,
          "result-count",
          rows.length === total
            ? formatNumber(rows.length)
            : `${formatNumber(rows.length)} of ${formatNumber(total)}`
        );

        // Sort indicators
        root.querySelectorAll("[data-sort]").forEach((th) => {
          th.classList.remove("is-sorted-asc", "is-sorted-desc");
          if (th.dataset.sort === state.sort.key) {
            th.classList.add(state.sort.dir === "asc" ? "is-sorted-asc" : "is-sorted-desc");
          }
        });

        // Empty state
        const empty = root.querySelector("[data-text='empty-state']");
        if (empty) empty.hidden = rows.length !== 0;
      }

      // Set default sort indicator (date desc)
      const dateTh = root.querySelector("[data-sort='activity_date']");
      if (dateTh) dateTh.classList.add("is-sorted-desc");

      render();

      // Footer
      if (metaDoc) {
        _setText(root, "data-asof", formatDate(metaDoc.generated_at || ""));
        _setText(root, "inventory-file", metaDoc.inventory_file || "—");
        _setText(root, "oseberg-folder", metaDoc.oseberg_folder || "—");
      }
    } catch (err) {
      renderError(root, err);
    }
  }

  // -------------------------------------------------------------------------
  // Township coverage page (townships.html)
  // -------------------------------------------------------------------------

  // PLSS section numbering follows a snake pattern. Returns the section number
  // for the cell at logical grid position (row, col), both 0-indexed from
  // top-left.
  function _plssSectionAt(row, col) {
    const PLSS_GRID = [
      [6, 5, 4, 3, 2, 1],
      [7, 8, 9, 10, 11, 12],
      [18, 17, 16, 15, 14, 13],
      [19, 20, 21, 22, 23, 24],
      [30, 29, 28, 27, 26, 25],
      [31, 32, 33, 34, 35, 36],
    ];
    return PLSS_GRID[row][col];
  }

  function _statusToCellClass(category) {
    switch (category) {
      case "HBP": return "twp-cell--hbp";
      case "LEASED": return "twp-cell--leased";
      case "NON_PRODUCING": return "twp-cell--non-producing";
      case "PENDING": return "twp-cell--pending";
      case "OPEN": return "twp-cell--open";
      default: return "twp-cell--other";
    }
  }

  // Pick the most informative status when a section has multiple tracts
  function _dominantStatus(statuses) {
    const priority = ["HBP", "LEASED", "NON_PRODUCING", "PENDING", "OPEN", "OTHER"];
    for (const p of priority) {
      if (statuses.includes(p)) return p;
    }
    return statuses[0] || "OTHER";
  }

  async function initTownships() {
    const root = document.querySelector("[data-page='townships']");
    if (!root) return;

    try {
      const [tractsDoc, productionDoc, regDoc, leasingDoc, wellsDoc, permitsDoc, metaDoc] =
        await Promise.all([
          loadJSON("data/tracts.json"),
          loadJSON("data/production.json"),
          loadJSON("data/regulatory.json"),
          loadJSON("data/leasing.json"),
          loadJSON("data/wells.json"),
          loadJSON("data/permits.json"),
          loadJSON("data/meta.json").catch(() => null),
        ]);
      const allTracts = tractsDoc.tracts || [];

      // Index data by section STR for fast section panel lookups
      const productionBySection = {};
      (productionDoc.production || []).forEach((p) => {
        (p.sections || []).forEach((s) => {
          if (!productionBySection[s]) productionBySection[s] = [];
          productionBySection[s].push(p);
        });
      });
      const regBySection = {};
      (regDoc.actions || []).forEach((a) => {
        (a.sections || []).forEach((s) => {
          if (!regBySection[s]) regBySection[s] = [];
          regBySection[s].push(a);
        });
      });
      const leasingBySection = {};
      (leasingDoc.leases || []).forEach((l) => {
        (l.sections || []).forEach((s) => {
          if (!leasingBySection[s]) leasingBySection[s] = [];
          leasingBySection[s].push(l);
        });
      });
      const wellsBySection = {};
      (wellsDoc.wells || []).forEach((w) => {
        (w.sections || []).forEach((s) => {
          if (!wellsBySection[s]) wellsBySection[s] = [];
          wellsBySection[s].push(w);
        });
      });
      const permitsBySection = {};
      (permitsDoc.permits || []).forEach((p) => {
        (p.sections || []).forEach((s) => {
          if (!permitsBySection[s]) permitsBySection[s] = [];
          permitsBySection[s].push(p);
        });
      });

      // Aggregate tracts by (township_range), then by section number
      // township_range is "12N-23W"; section number parsed from str's leading "NN-"
      const byTownship = {};
      allTracts.forEach((t) => {
        const tr = t.township_range;
        const secNum = parseInt(t.str.split("-")[0], 10);
        if (!byTownship[tr]) {
          byTownship[tr] = { township_range: tr, county: t.county, sections: {} };
        }
        if (!byTownship[tr].sections[secNum]) {
          byTownship[tr].sections[secNum] = [];
        }
        byTownship[tr].sections[secNum].push(t);
      });

      // Populate county filter
      const counties = Array.from(new Set(Object.values(byTownship).map((tw) => tw.county))).sort();
      const countySel = root.querySelector("select[data-filter='county']");
      counties.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        countySel.appendChild(opt);
      });

      const state = { filters: { county: "", show: "" } };

      root.querySelectorAll("[data-filter]").forEach((el) => {
        el.addEventListener("change", () => {
          state.filters[el.dataset.filter] = el.value;
          render();
        });
      });
      root.querySelector("[data-action='reset-filters']").addEventListener("click", () => {
        state.filters = { county: "", show: "" };
        root.querySelectorAll("[data-filter]").forEach((el) => { el.value = ""; });
        render();
      });

      function _sectionPasses(sectionTracts, filter) {
        if (!filter) return true;
        if (filter === "HAS_REG") {
          return sectionTracts.some((t) => !!t.regulatory_status);
        }
        const statuses = sectionTracts.map((t) => t.status_category);
        return statuses.includes(filter);
      }

      function _townshipPasses(township, filters) {
        if (filters.county && township.county !== filters.county) return false;
        if (!filters.show) return true;
        // At least one section must pass the show filter
        return Object.values(township.sections).some(
          (st) => _sectionPasses(st, filters.show)
        );
      }

      function _renderTownshipCard(township, filters) {
        const card = document.createElement("article");
        card.className = "township-card";

        const header = document.createElement("div");
        header.className = "township-card__header";
        const title = document.createElement("h3");
        title.className = "township-card__title";
        title.textContent = township.township_range;
        const county = document.createElement("span");
        county.className = "township-card__county";
        county.textContent = township.county;
        header.appendChild(title);
        header.appendChild(county);
        card.appendChild(header);

        const grid = document.createElement("div");
        grid.className = "twp-grid";
        // Render 6x6 cells in the PLSS snake order
        for (let r = 0; r < 6; r++) {
          for (let c = 0; c < 6; c++) {
            const sec = _plssSectionAt(r, c);
            const cell = document.createElement("div");
            cell.className = "twp-cell";
            const secTracts = township.sections[sec] || [];
            if (secTracts.length > 0) {
              const passes = _sectionPasses(secTracts, filters.show);
              const dominant = _dominantStatus(secTracts.map((t) => t.status_category));
              cell.classList.add("twp-cell--owned", _statusToCellClass(dominant));
              if (!passes && filters.show) {
                cell.classList.add("twp-cell--filtered");
              }
              const hasReg = secTracts.some((t) => !!t.regulatory_status);
              if (hasReg) cell.classList.add("twp-cell--has-reg");
              const tractCount = secTracts.length;
              cell.title = `Section ${sec} · ${tractCount} owned tract${tractCount > 1 ? "s" : ""} (${formatStatus(dominant)})`;
              cell.dataset.section = sec;
              cell.dataset.str = `${String(sec).padStart(2, "0")}-${township.township_range}`;
              cell.addEventListener("click", () => {
                if (!cell.classList.contains("twp-cell--filtered")) {
                  _openSectionPanel(cell.dataset.str, secTracts);
                }
              });
            } else {
              cell.title = `Section ${sec} · not owned`;
            }
            const num = document.createElement("div");
            num.className = "sec-num";
            num.textContent = String(sec);
            cell.appendChild(num);
            if (secTracts.length > 0) {
              const cnt = document.createElement("div");
              cnt.className = "sec-count";
              cnt.textContent = secTracts.length + " tr";
              cell.appendChild(cnt);
            }
            grid.appendChild(cell);
          }
        }
        card.appendChild(grid);

        // Footer stats
        const ownedSecs = Object.keys(township.sections).length;
        const allTractsInTwp = Object.values(township.sections).flat();
        const hbpCount = allTractsInTwp.filter((t) => t.status_category === "HBP").length;
        const totalNRA = allTractsInTwp.reduce((s, t) => s + (t.nra || 0), 0);
        const footer = document.createElement("div");
        footer.className = "township-card__footer";
        const left = document.createElement("span");
        left.textContent = `${ownedSecs}/36 sec · ${hbpCount} HBP`;
        const right = document.createElement("span");
        right.textContent = `${formatNumber(totalNRA, { decimals: 1 })} NRA`;
        footer.appendChild(left);
        footer.appendChild(right);
        card.appendChild(footer);
        return card;
      }

      function render() {
        const host = root.querySelector("[data-townships-grid]");
        _replaceContent(host, []);

        const townships = Object.values(byTownship)
          .filter((tw) => _townshipPasses(tw, state.filters))
          .sort((a, b) => {
            if (a.county !== b.county) return a.county.localeCompare(b.county);
            return a.township_range.localeCompare(b.township_range);
          });

        if (townships.length === 0) {
          const empty = root.querySelector("[data-text='empty-state']");
          empty.hidden = false;
          return;
        }
        root.querySelector("[data-text='empty-state']").hidden = true;
        townships.forEach((tw) => host.appendChild(_renderTownshipCard(tw, state.filters)));

        // Hero stats
        const totalSections = townships.reduce((s, tw) => s + Object.keys(tw.sections).length, 0);
        _setText(
          root,
          "hero-stats",
          `${formatNumber(totalSections)} owned sections across ${townships.length} unique township${townships.length === 1 ? "" : "s"} in ${new Set(townships.map((tw) => tw.county)).size} counties`
        );
      }

      // Slide-out panel
      function _openSectionPanel(str, sectionTracts) {
        const panel = root.parentNode.querySelector("[data-section-panel]") ||
                      document.querySelector("[data-section-panel]");
        const backdrop = document.querySelector("[data-section-panel-backdrop]");
        const content = document.querySelector("[data-section-panel-content]");
        if (!panel || !content) return;

        _replaceContent(content, []);

        // Header
        const t0 = sectionTracts[0];
        const h = document.createElement("h2");
        h.className = "section-panel__title";
        h.textContent = `Section ${parseInt(t0.str.split("-")[0], 10)} · ${t0.township_range}`;
        content.appendChild(h);

        const sub = document.createElement("p");
        sub.className = "section-panel__subtitle";
        sub.textContent = `${t0.county} County · STR ${t0.str}`;
        content.appendChild(sub);

        const _section = (heading, contentNodes) => {
          const sec = document.createElement("section");
          sec.className = "section-panel__section";
          const h3 = document.createElement("h3");
          h3.className = "section-panel__heading";
          h3.textContent = heading;
          sec.appendChild(h3);
          if (contentNodes.length === 0) {
            const e = document.createElement("p");
            e.className = "section-panel__empty";
            e.textContent = "None.";
            sec.appendChild(e);
          } else {
            const ul = document.createElement("ul");
            ul.className = "section-panel__list";
            contentNodes.forEach((n) => ul.appendChild(n));
            sec.appendChild(ul);
          }
          return sec;
        };

        // Owned tracts list (with inventory-flagged REG annotation when present)
        const tractItems = sectionTracts.map((t) => {
          const li = document.createElement("li");
          const link = document.createElement("a");
          link.className = "section-panel__list-id";
          link.href = "tract.html?id=" + encodeURIComponent(t.tract_id);
          link.textContent = t.tract_id;
          li.appendChild(link);
          const meta = document.createElement("span");
          if (t.type === "mineral") {
            meta.textContent = `${t.deal_name} · ${formatNumber(t.nra, { decimals: 2 })} NRA · ${formatStatus(t.status_category)}`;
          } else {
            meta.textContent = `ORRI · ${formatNumber(t.nra, { decimals: 2 })} NRA · ${formatStatus(t.status_category)}`;
          }
          li.appendChild(meta);
          if (t.regulatory_status) {
            const regBadge = document.createElement(t.regulatory_url ? "a" : "span");
            regBadge.className = "reg-badge";
            regBadge.textContent = _smartTitleCase(t.regulatory_status);
            if (t.regulatory_url) {
              regBadge.href = t.regulatory_url;
              regBadge.target = "_blank";
              regBadge.rel = "noopener noreferrer";
              const arrow = document.createElement("span");
              arrow.className = "reg-badge__arrow";
              arrow.textContent = "↗";
              regBadge.appendChild(arrow);
            }
            regBadge.title = "OCC regulatory filing" + (t.regulatory_url
              ? " — Oseberg link (opens in new tab)"
              : "");
            li.appendChild(regBadge);
          }
          return li;
        });
        content.appendChild(_section(`Owned tracts (${sectionTracts.length})`, tractItems));

        // Producing leases
        const prod = productionBySection[str] || [];
        const prodItems = prod.map((p) => {
          const li = document.createElement("li");
          const name = document.createElement("strong");
          name.textContent = (p.lease_name || p.production_id) + " · " + (p.operator || "—");
          li.appendChild(name);
          li.appendChild(document.createElement("br"));
          const stats = document.createElement("span");
          stats.style.fontSize = "12px";
          stats.style.color = "var(--color-text-secondary)";
          stats.textContent = `Cum: ${formatNumber(p.cumulative_oil_bbl, { decimals: 0 })} bbl + ${formatNumber(p.cumulative_gas_mcf, { decimals: 0 })} mcf · Last prod ${formatDate(p.last_prod_date)}`;
          li.appendChild(stats);
          return li;
        });
        content.appendChild(_section(`Producing leases (${prod.length})`, prodItems));

        // Wells
        const wells = wellsBySection[str] || [];
        const wellItems = wells.slice(0, 10).map((w) => {
          const li = document.createElement("li");
          li.textContent = `${w.well_id} · ${w.well_name || "—"} · ${w.operator || "—"} (${w.well_status || "—"})`;
          return li;
        });
        if (wells.length > 10) {
          const more = document.createElement("li");
          more.className = "section-panel__empty";
          more.textContent = `… and ${wells.length - 10} more`;
          wellItems.push(more);
        }
        content.appendChild(_section(`Wells (${wells.length})`, wellItems));

        // Permits
        const perms = permitsBySection[str] || [];
        const permItems = perms.slice(0, 5).map((p) => {
          const li = document.createElement("li");
          li.textContent = `${p.permit_number || p.permit_id} · ${formatDate(p.permit_date)} · ${p.operator || "—"}`;
          return li;
        });
        if (perms.length > 5) {
          const more = document.createElement("li");
          more.className = "section-panel__empty";
          more.textContent = `… and ${perms.length - 5} more`;
          permItems.push(more);
        }
        content.appendChild(_section(`OCC / BLM permits (${perms.length})`, permItems));

        // Regulatory
        const regs = regBySection[str] || [];
        const regItems = regs.slice(0, 5).map((r) => {
          const li = document.createElement("li");
          li.textContent = `[${formatDate(r.filing_date)}] ${formatRegulatoryType(r.type)} · ${r.applicant || "—"} (cause ${r.cause_number || "—"})`;
          return li;
        });
        if (regs.length > 5) {
          const more = document.createElement("li");
          more.className = "section-panel__empty";
          more.textContent = `… and ${regs.length - 5} more`;
          regItems.push(more);
        }
        content.appendChild(_section(`OCC regulatory actions (${regs.length})`, regItems));

        // Recent leasing on owned tracts
        const leasesHere = (leasingBySection[str] || []).slice(0, 5);
        const leaseItems = leasesHere.map((l) => {
          const li = document.createElement("li");
          li.textContent = `[${formatDate(l.recording_date)}] ${l.lessor || "—"} → ${l.lessee || "—"}`;
          return li;
        });
        if ((leasingBySection[str] || []).length > 5) {
          const more = document.createElement("li");
          more.className = "section-panel__empty";
          more.textContent = `… and ${(leasingBySection[str] || []).length - 5} more`;
          leaseItems.push(more);
        }
        content.appendChild(_section(`Recent leasing on owned tracts (${(leasingBySection[str] || []).length})`, leaseItems));

        panel.hidden = false;
        panel.setAttribute("aria-hidden", "false");
        backdrop.hidden = false;
      }

      function _closeSectionPanel() {
        const panel = document.querySelector("[data-section-panel]");
        const backdrop = document.querySelector("[data-section-panel-backdrop]");
        if (panel) {
          panel.hidden = true;
          panel.setAttribute("aria-hidden", "true");
        }
        if (backdrop) backdrop.hidden = true;
      }

      document.querySelector("[data-section-panel-close]")?.addEventListener("click", _closeSectionPanel);
      document.querySelector("[data-section-panel-backdrop]")?.addEventListener("click", _closeSectionPanel);
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") _closeSectionPanel();
      });

      render();

      // Footer
      if (metaDoc) {
        _setText(root, "data-asof", formatDate(metaDoc.generated_at || ""));
        _setText(root, "inventory-file", metaDoc.inventory_file || "—");
        _setText(root, "oseberg-folder", metaDoc.oseberg_folder || "—");
      }
    } catch (err) {
      renderError(root, err);
    }
  }

  // -------------------------------------------------------------------------
  // Wells page (wells.html)
  // -------------------------------------------------------------------------

  // Formation classification: normalize the raw formation/reservoir text from
  // completions.json (formation) or production.json (reservoir_name) into one
  // of the canonical categories the filter dropdown exposes. Matching is
  // substring-based and order-sensitive (Red Fork before Cherokee since Red
  // Fork is within the Cherokee Group nomenclature).
  function _classifyFormation(rawText) {
    if (!rawText) return "OTHER";
    const t = String(rawText).toUpperCase();
    if (t.includes("RED FORK") || t.includes("REDFORK")) return "REDFORK";
    if (t.includes("CHEROKEE")) return "CHEROKEE";
    if (t.includes("GRANITE WASH") || t.includes("GRANITE")) return "GRANITE_WASH";
    if (t.includes("CLEVELAND")) return "CLEVELAND";
    if (t.includes("TONKAWA")) return "TONKAWA";
    if (t.includes("ATOKA")) return "ATOKA";
    return "OTHER";
  }

  function _formationLabel(category) {
    switch (category) {
      case "CHEROKEE":     return "Cherokee";
      case "REDFORK":      return "Red Fork";
      case "GRANITE_WASH": return "Granite Wash";
      case "CLEVELAND":    return "Cleveland";
      case "TONKAWA":      return "Tonkawa";
      case "ATOKA":        return "Atoka";
      default:             return "Other / Unknown";
    }
  }

  function _formationColor(category) {
    switch (category) {
      case "CHEROKEE":     return "#9b2c31";  // maroon
      case "REDFORK":      return "#c4636a";  // maroon-light
      case "GRANITE_WASH": return "#2f6e3f";  // green
      case "CLEVELAND":    return "#4f8a55";  // green-mid
      case "TONKAWA":      return "#798e8f";  // teal-gray
      case "ATOKA":        return "#54595f";  // dark gray
      default:             return "#c7c7c0";  // light gray
    }
  }

  // Build a circle marker for a well, sized by lateral length and
  // colored by formation. "Key" wells (Cherokee/Red Fork in last 5 yrs)
  // get a thicker outline.
  function _wellMarker(well, isKey) {
    const color = _formationColor(well.formation_category);
    const ll = well.lateral_length_ft || 0;
    // Marker radius: 4 to 9 px based on lateral length
    const radius = ll ? Math.max(4, Math.min(9, 4 + (ll / 12000) * 5)) : 4;
    const opts = {
      radius: radius,
      color: isKey ? "#222222" : color,
      weight: isKey ? 2 : 1,
      fillColor: color,
      fillOpacity: 0.85,
    };
    return window.L.circleMarker([well.lat, well.lon], opts);
  }

  function _wellPopupHtml(well, ownedTractIds) {
    // Build the popup DOM safely (no innerHTML on untrusted data)
    const wrap = document.createElement("div");
    const title = document.createElement("div");
    title.className = "well-popup__title";
    title.textContent = well.well_name || well.well_id || "Well";
    wrap.appendChild(title);
    const sub = document.createElement("div");
    sub.className = "well-popup__subtitle";
    sub.textContent = `API ${well.well_id || "—"} · ${well.county || "—"}`;
    wrap.appendChild(sub);

    const kv = document.createElement("dl");
    kv.className = "well-popup__kv";
    const row = (k, v) => {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      if (v instanceof Node) dd.appendChild(v);
      else dd.textContent = v == null ? "—" : String(v);
      kv.appendChild(dt);
      kv.appendChild(dd);
    };
    row("Operator", well.operator || "—");
    row("Formation", _formationLabel(well.formation_category));
    row("Profile", well.wellbore_profile || "—");
    row("Spud", formatDate(well.spud_date));
    row("Completion", formatDate(well.completion_date));
    row("Lateral length", well.lateral_length_ft ? formatNumber(well.lateral_length_ft) + " ft" : "—");
    row("Status", well.well_status || "—");
    if (well.cumulative_oil_bbl) row("Cum oil", formatNumber(well.cumulative_oil_bbl, { decimals: 0 }) + " bbl");
    if (well.cumulative_gas_mcf) row("Cum gas", formatNumber(well.cumulative_gas_mcf, { decimals: 0 }) + " mcf");
    wrap.appendChild(kv);

    const footer = document.createElement("div");
    footer.className = "well-popup__footer";
    if (ownedTractIds && ownedTractIds.length) {
      const span = document.createElement("span");
      span.style.color = "var(--color-text-secondary)";
      span.appendChild(document.createTextNode("Owned overlap: "));
      ownedTractIds.forEach((tid, i) => {
        if (i > 0) span.appendChild(document.createTextNode(", "));
        const a = document.createElement("a");
        a.href = "tract.html?id=" + encodeURIComponent(tid);
        a.textContent = tid;
        span.appendChild(a);
      });
      footer.appendChild(span);
    }
    if (well.oseberg_url) {
      if (footer.firstChild) footer.appendChild(document.createElement("br"));
      const a = _link("View OCC record", well.oseberg_url, { external: true });
      footer.appendChild(a);
    }
    if (footer.firstChild) wrap.appendChild(footer);
    return wrap;
  }

  async function initWells() {
    const root = document.querySelector("[data-page='wells']");
    if (!root) return;
    if (typeof window.L === "undefined") {
      renderError(root, new Error("Leaflet failed to load. Check network connectivity to unpkg.com."));
      return;
    }

    try {
      const [wellsDoc, completionsDoc, productionDoc, tractsDoc, metaDoc] = await Promise.all([
        loadJSON("data/wells.json"),
        loadJSON("data/completions.json"),
        loadJSON("data/production.json"),
        loadJSON("data/tracts.json"),
        loadJSON("data/meta.json").catch(() => null),
      ]);
      const allWells = wellsDoc.wells || [];
      const completions = completionsDoc.completions || [];
      const production = productionDoc.production || [];
      const tracts = tractsDoc.tracts || [];

      // Build owned-section -> tract IDs lookup
      const ownedByStr = {};
      tracts.forEach((t) => {
        if (!ownedByStr[t.str]) ownedByStr[t.str] = [];
        ownedByStr[t.str].push(t.tract_id);
      });

      // Build well -> formation lookup. Prefer completion's formation;
      // fall back to production's reservoir_name when no completion match.
      const formationByApi = {};
      completions.forEach((c) => {
        if (c.well_id && c.formation && !formationByApi[c.well_id]) {
          formationByApi[c.well_id] = c.formation;
        }
      });
      // Fallback: production lease records carry api_numbers[] and reservoir_name.
      production.forEach((p) => {
        const reservoir = p.reservoir_name;
        if (!reservoir) return;
        (p.api_numbers || []).forEach((api) => {
          if (!formationByApi[api]) formationByApi[api] = reservoir;
        });
      });

      // Build well -> {cum_oil, cum_gas} via the lease-level production data.
      // Note: per-well-per-month rate data isn't available; we use the lease
      // sums as a proxy when the well is the only one on the lease, otherwise
      // we just expose the lease totals as a contextual hint.
      const prodByApi = {};
      production.forEach((p) => {
        (p.api_numbers || []).forEach((api) => {
          if (!prodByApi[api]) {
            prodByApi[api] = {
              cumulative_oil_bbl: p.cumulative_oil_bbl,
              cumulative_gas_mcf: p.cumulative_gas_mcf,
              last_prod_date: p.last_prod_date,
              lease_name: p.lease_name,
            };
          }
        });
      });

      // Enrich each well with formation, owned-tract overlap, and cum production
      const enriched = allWells.map((w) => {
        const rawFormation = formationByApi[w.well_id] || null;
        const formation_category = _classifyFormation(rawFormation);
        const overlap = [];
        (w.sections || []).forEach((s) => {
          (ownedByStr[s] || []).forEach((tid) => {
            if (!overlap.includes(tid)) overlap.push(tid);
          });
        });
        const prod = prodByApi[w.well_id] || {};
        return {
          ...w,
          formation_raw: rawFormation,
          formation_category,
          owned_tract_ids: overlap,
          cumulative_oil_bbl: prod.cumulative_oil_bbl || null,
          cumulative_gas_mcf: prod.cumulative_gas_mcf || null,
        };
      });

      // Populate filter dropdowns
      const counties = Array.from(new Set(enriched.map((w) => w.county).filter(Boolean))).sort();
      const countySel = root.querySelector("select[data-filter='county']");
      counties.forEach((c) => {
        const o = document.createElement("option");
        o.value = c; o.textContent = c; countySel.appendChild(o);
      });
      const operators = Array.from(new Set(enriched.map((w) => w.operator).filter(Boolean))).sort();
      const opSel = root.querySelector("select[data-filter='operator']");
      operators.forEach((o) => {
        const el = document.createElement("option");
        el.value = o; el.textContent = o; opSel.appendChild(el);
      });

      // Initial filter state — defaults per Gib's prompt
      const state = {
        filters: {
          formation: "CHEROKEE_OR_REDFORK",
          vintage: "5",
          county: "",
          operator: "",
          "min-ll": "",
          search: "",
        },
      };

      const filterInputs = root.querySelectorAll("[data-filter]");
      filterInputs.forEach((el) => {
        const ev = el.tagName === "SELECT" ? "change" : "input";
        if (state.filters[el.dataset.filter] !== undefined && el.tagName === "SELECT") {
          el.value = state.filters[el.dataset.filter];
        }
        el.addEventListener(ev, () => {
          state.filters[el.dataset.filter] = el.value;
          render();
        });
      });
      root.querySelector("[data-action='reset-filters']").addEventListener("click", () => {
        state.filters = {
          formation: "CHEROKEE_OR_REDFORK",
          vintage: "5",
          county: "",
          operator: "",
          "min-ll": "",
          search: "",
        };
        filterInputs.forEach((el) => {
          if (state.filters[el.dataset.filter] !== undefined) {
            el.value = state.filters[el.dataset.filter];
          } else {
            el.value = "";
          }
        });
        render();
      });

      // Initialize Leaflet map. Center on the mean of well lat/lons.
      const validCoords = enriched.filter((w) => w.lat && w.lon);
      const meanLat = validCoords.reduce((s, w) => s + w.lat, 0) / Math.max(1, validCoords.length);
      const meanLon = validCoords.reduce((s, w) => s + w.lon, 0) / Math.max(1, validCoords.length);

      // Base layers. Carto light-gray cadastral stays the default — it's
      // the cleanest backdrop for property work and matches the rest of
      // the site's restrained palette. Esri imagery is included for the
      // buyer who wants to look at actual pads/pipelines, and OSM is
      // there for road context if needed.
      // Esri World Light Gray Canvas — free, unauthenticated, cadastral-light
      // backdrop. Switched from CARTO Positron in Dec 2026 when CARTO started
      // requiring API keys on its public tile CDN. Esri's canvas has the same
      // McKinsey-publication aesthetic (light gray, minimal labels) and needs
      // no key rotation. Same variable name kept so the layer-control labels
      // and references downstream don't need to change.
      const cartoLight = window.L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS',
          maxZoom: 16,
        }
      );
      const esriImagery = window.L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
          maxZoom: 19,
        }
      );
      const osm = window.L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19,
        }
      );

      // PLSS overlay: BLM National Public Land Survey System grid. Server
      // hands back Township boundaries down to ~scale 4M and Section
      // boundaries (1-36) down to ~scale 500K, with quarter-section
      // intersections at deep zoom. Labels (e.g. "12N 23W") come baked in
      // from the BLM service, so we don't add anything client-side.
      const plssLayer = window.L && window.L.esri
        ? window.L.esri.dynamicMapLayer({
            url: "https://gis.blm.gov/arcgis/rest/services/Cadastral/BLM_Natl_PLSS_CadNSDI/MapServer",
            opacity: 0.7,
            format: "png32",
            transparent: true,
            attribution: 'PLSS grid &copy; <a href="https://www.blm.gov/services/geospatial">BLM National PLSS</a>',
          })
        : null;

      const map = window.L.map("wells-map", {
        center: [meanLat || 35.7, meanLon || -99.5],
        zoom: 9,
        scrollWheelZoom: true,
        layers: plssLayer ? [cartoLight, plssLayer] : [cartoLight],
      });

      // Layer-control widget in the top-right. Kept un-collapsed by default
      // because the PLSS toggle is one of the more useful affordances on
      // this page — a buyer should see it without having to discover it.
      const overlays = {};
      if (plssLayer) {
        overlays["PLSS grid (BLM)"] = plssLayer;
      }
      window.L.control
        .layers(
          {
            "Light cadastral": cartoLight,
            "Satellite (Esri)": esriImagery,
            "OpenStreetMap": osm,
          },
          overlays,
          { position: "topright", collapsed: false }
        )
        .addTo(map);

      // Layer group for filtered well markers (cleared & re-added on each render)
      const markerLayer = window.L.layerGroup().addTo(map);

      function _wellPasses(w, f) {
        // Formation
        if (f.formation === "CHEROKEE_OR_REDFORK") {
          if (w.formation_category !== "CHEROKEE" && w.formation_category !== "REDFORK") return false;
        } else if (f.formation && w.formation_category !== f.formation) {
          return false;
        }
        // Vintage
        const years = parseInt(f.vintage, 10);
        if (years && w.spud_date) {
          const today = new Date();
          const spud = new Date(w.spud_date + "T00:00:00Z");
          const cutoff = new Date(today.getTime() - years * 365 * 24 * 3600 * 1000);
          if (spud < cutoff) return false;
        } else if (years && !w.spud_date) {
          // No spud date — drop when a vintage filter is active
          return false;
        }
        // County
        if (f.county && w.county !== f.county) return false;
        // Operator
        if (f.operator && w.operator !== f.operator) return false;
        // Min LL
        const minLl = parseFloat(f["min-ll"]);
        if (!isNaN(minLl) && minLl > 0) {
          if (!w.lateral_length_ft || w.lateral_length_ft < minLl) return false;
        }
        // Search
        const q = (f.search || "").trim().toLowerCase();
        if (q) {
          const haystack = [
            w.well_id, w.well_name, w.operator, w.county, w.formation_raw,
            (w.owned_tract_ids || []).join(" "),
          ].filter(Boolean).join(" ").toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      }

      function _renderMap(filteredWells) {
        markerLayer.clearLayers();
        const fiveYearsAgo = new Date(Date.now() - 5 * 365 * 24 * 3600 * 1000);
        filteredWells.forEach((w) => {
          if (!w.lat || !w.lon) return;
          const isCherryRF = w.formation_category === "CHEROKEE" || w.formation_category === "REDFORK";
          const isRecent = w.spud_date && new Date(w.spud_date + "T00:00:00Z") >= fiveYearsAgo;
          const isKey = isCherryRF && isRecent;
          const marker = _wellMarker(w, isKey);
          marker.bindPopup(_wellPopupHtml(w, w.owned_tract_ids));
          markerLayer.addLayer(marker);
        });
      }

      function _renderKPIs(filteredWells) {
        const total = filteredWells.length;
        const cherokee = filteredWells.filter((w) => w.formation_category === "CHEROKEE").length;
        const redfork = filteredWells.filter((w) => w.formation_category === "REDFORK").length;
        const ops = new Set(filteredWells.map((w) => w.operator).filter(Boolean)).size;
        const llVals = filteredWells.map((w) => w.lateral_length_ft).filter((v) => typeof v === "number" && v > 0);
        const avgLl = llVals.length ? llVals.reduce((s, v) => s + v, 0) / llVals.length : 0;
        const cumOilBbl = filteredWells.reduce((s, w) => s + (w.cumulative_oil_bbl || 0), 0);
        _setKpi(root, "total", formatNumber(total));
        _setKpi(root, "cherokee", formatNumber(cherokee));
        _setKpi(root, "redfork", formatNumber(redfork));
        _setKpi(root, "operators", formatNumber(ops));
        _setKpi(root, "avg-ll", avgLl ? formatNumber(avgLl, { decimals: 0 }) : "—");
        _setKpi(root, "cum-oil", cumOilBbl
          ? formatNumber(cumOilBbl / 1000, { decimals: 0 })  // MBBL
          : "—");
      }

      function _wellSortableValue(w, key) {
        if (key === "api") return w.well_id;
        if (key === "formation") return _formationLabel(w.formation_category);
        return w[key];
      }

      const tableSort = { key: "spud_date", dir: "desc" };
      root.querySelectorAll("[data-sort]").forEach((th) => {
        th.addEventListener("click", () => {
          const k = th.dataset.sort;
          if (tableSort.key === k) tableSort.dir = tableSort.dir === "asc" ? "desc" : "asc";
          else { tableSort.key = k; tableSort.dir = "asc"; }
          render();
        });
      });

      function _renderTable(filteredWells) {
        const rows = filteredWells.slice().sort((a, b) => {
          const av = _wellSortableValue(a, tableSort.key);
          const bv = _wellSortableValue(b, tableSort.key);
          if (av == null && bv == null) return 0;
          if (av == null) return 1;
          if (bv == null) return -1;
          if (typeof av === "number" && typeof bv === "number") {
            return tableSort.dir === "asc" ? av - bv : bv - av;
          }
          const cmp = String(av).toLowerCase().localeCompare(String(bv).toLowerCase());
          return tableSort.dir === "asc" ? cmp : -cmp;
        });
        const tbody = root.querySelector("[data-wells-rows]");
        while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
        rows.forEach((w) => {
          const tr = document.createElement("tr");
          // API as link to OCC record
          const apiTd = document.createElement("td");
          apiTd.className = "data-table__cell--id";
          apiTd.appendChild(_link(w.well_id, w.oseberg_url, { external: !!w.oseberg_url }));
          tr.appendChild(apiTd);
          tr.appendChild(_td(w.well_name));
          tr.appendChild(_td(w.operator));
          // Formation cell with little color dot
          const fmCell = document.createElement("td");
          const dot = document.createElement("span");
          dot.style.cssText = `display:inline-block;width:9px;height:9px;background:${_formationColor(w.formation_category)};margin-right:6px;vertical-align:middle;`;
          fmCell.appendChild(dot);
          fmCell.appendChild(document.createTextNode(_formationLabel(w.formation_category)));
          tr.appendChild(fmCell);
          tr.appendChild(_td(w.county));
          tr.appendChild(_td(formatDate(w.spud_date)));
          tr.appendChild(_td(w.lateral_length_ft ? formatNumber(w.lateral_length_ft) : "—",
                             { cls: "data-table__cell--num" }));
          tr.appendChild(_td(w.cumulative_oil_bbl ? formatNumber(w.cumulative_oil_bbl, { decimals: 0 }) : "—",
                             { cls: "data-table__cell--num" }));
          tr.appendChild(_td(w.cumulative_gas_mcf ? formatNumber(w.cumulative_gas_mcf, { decimals: 0 }) : "—",
                             { cls: "data-table__cell--num" }));
          // Owned overlap
          if (w.owned_tract_ids && w.owned_tract_ids.length) {
            const td = document.createElement("td");
            w.owned_tract_ids.forEach((tid, i) => {
              if (i > 0) td.appendChild(document.createTextNode(", "));
              const a = document.createElement("a");
              a.href = "tract.html?id=" + encodeURIComponent(tid);
              a.textContent = tid;
              td.appendChild(a);
            });
            tr.appendChild(td);
          } else {
            tr.appendChild(_td("—", { cls: "data-table__cell--muted" }));
          }
          tbody.appendChild(tr);
        });
        // Sort indicator
        root.querySelectorAll("[data-sort]").forEach((th) => {
          th.classList.remove("is-sorted-asc", "is-sorted-desc");
          if (th.dataset.sort === tableSort.key) {
            th.classList.add(tableSort.dir === "asc" ? "is-sorted-asc" : "is-sorted-desc");
          }
        });
        _setText(root, "table-count", `${rows.length} of ${enriched.length}`);
      }

      function render() {
        const filtered = enriched.filter((w) => _wellPasses(w, state.filters));
        _renderKPIs(filtered);
        _renderMap(filtered);
        _renderTable(filtered);
        _setText(
          root,
          "hero-stats",
          `${formatNumber(filtered.length)} wells in current view — across ${new Set(filtered.map(w => w.operator).filter(Boolean)).size} operators`
        );
        const empty = root.querySelector("[data-text='empty-state']");
        if (empty) empty.hidden = filtered.length !== 0;
      }

      render();

      // Footer
      if (metaDoc) {
        _setText(root, "data-asof", formatDate(metaDoc.generated_at || ""));
        _setText(root, "inventory-file", metaDoc.inventory_file || "—");
        _setText(root, "oseberg-folder", metaDoc.oseberg_folder || "—");
      }
    } catch (err) {
      renderError(root, err);
    }
  }

  function _setKpi(root, key, val) {
    const el = root.querySelector(`[data-kpi='${key}']`);
    if (el) el.textContent = val;
  }

  // -------------------------------------------------------------------------
  // Map page (site/map.html)
  //
  // Recreates the QGIS-built presentation map as an interactive Leaflet
  // view: same layer stack (owned tracts + OCC activity + producing leases
  // + well laterals + PLSS overlay + county outlines), each layer
  // independently toggleable, click anywhere for the underlying record.
  // -------------------------------------------------------------------------

  // Layer-style tokens — kept inline so the map page palette stays in sync
  // with the QGIS export. Edits here should mirror the symbology in
  // scripts/build_presentation_map.py.
  const MAP_COLORS = {
    maroon: "#9b2c31",
    maroonDark: "#7a2126",
    counties_owned: "#9b2c31",
    counties_other: "#aeaea6",
    owned_fill: "#9b2c31",
    owned_stroke: "#7a2126",
    producing_fill: "#a5a5a0",
    producing_stroke: "#737370",
    spacing_stroke: "#1e3a6b",
    pooling_stroke: "#704a18",
    permit_fill: "#e68c46",
    permit_stroke: "#b46428",
    completion_fill: "#2f6e3f",
    completion_stroke: "#1e4b2a",
    lateral_stroke: "#1e1e1e",
    leasing_fill: "#5b21b6",
    leasing_stroke: "#3b0f78",
  };

  const COUNTY_FOOTPRINT_FIPS = {
    "40015": "Caddo",
    "40039": "Custer",
    "40129": "Roger Mills",
    "40149": "Washita",
  };

  async function initMap() {
    const root = document.querySelector("[data-page='map']");
    if (!root) return;

    try {
      // Optional metadata for the footer
      const metaDoc = await loadJSON("data/meta.json").catch(() => null);
      if (metaDoc) {
        _setText(root, "data-asof", formatDate(metaDoc.generated_at || ""));
        _setText(root, "inventory-file", metaDoc.inventory_file || "—");
        _setText(root, "oseberg-folder", metaDoc.oseberg_folder || "—");
      }

      // Initial map view — same AOI as the QGIS export (4-county bbox).
      // Default basemap: Esri Light Gray (free, unauthenticated). Replaces
      // CARTO Positron after CARTO's Dec 2026 API-key enforcement. Same
      // variable name kept so downstream references/labels don't shift.
      const cartoLight = window.L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS',
          maxZoom: 16,
        }
      );
      const esriImagery = window.L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution:
            "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
          maxZoom: 19,
        }
      );

      const plssLayer = window.L && window.L.esri
        ? window.L.esri.dynamicMapLayer({
            url:
              "https://gis.blm.gov/arcgis/rest/services/Cadastral/" +
              "BLM_Natl_PLSS_CadNSDI/MapServer",
            opacity: 0.55,
            format: "png32",
            transparent: true,
            attribution:
              'PLSS grid &copy; <a href="https://www.blm.gov/services/geospatial">BLM National PLSS</a>',
          })
        : null;

      const map = window.L.map("wab-map", {
        center: [35.45, -99.05],
        zoom: 9,
        scrollWheelZoom: true,
        zoomControl: true,
        layers: plssLayer ? [cartoLight, plssLayer] : [cartoLight],
      });

      // ---- Vector layers ----
      // Load all GeoJSON in parallel; render each as a Leaflet GeoJSON layer
      // with style + popup matched to its symbology in the QGIS export.

      const [
        countiesDoc,
        ownedDoc,
        producingDoc,
        wellLateralsDoc,
        spacingDoc,
        poolingDoc,
        permitsDoc,
        permitsPointsDoc,
        completionsDoc,
      ] = await Promise.all([
        fetch("assets/ok-counties.geojson")
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        loadJSON("data/owned_tracts.geojson"),
        loadJSON("data/maps/producing_leases.geojson"),
        loadJSON("data/maps/well_laterals.geojson"),
        loadJSON("data/maps/spacing_units.geojson"),
        loadJSON("data/maps/pooling_units.geojson"),
        loadJSON("data/maps/drilling_permits.geojson"),
        loadJSON("data/maps/drilling_permits_points.geojson"),
        loadJSON("data/maps/completions.geojson"),
      ]);
      // Leasing is heavy enough (~200 kB) that we let it load lazily; if it
      // fails (e.g. asset not yet deployed) the layer just isn't offered.
      const leasingDoc = await loadJSON("data/maps/leasing_by_section.geojson")
        .catch(() => null);

      // The OK counties GeoJSON isn't shipped under /assets — fall back to
      // skipping the county-outlines layer if it's not present. (We don't
      // strictly need it: the basemap shows county lines faintly already.)
      const countyOutlines = countiesDoc
        ? window.L.geoJSON(countiesDoc, {
            style: (feat) => {
              const owned = ["Caddo", "Custer", "Roger Mills", "Washita"]
                .includes(feat.properties.name);
              return {
                fillOpacity: 0,
                color: owned
                  ? MAP_COLORS.counties_owned
                  : MAP_COLORS.counties_other,
                weight: owned ? 2.5 : 1,
                opacity: owned ? 1 : 0.6,
                interactive: false,
              };
            },
          })
        : null;

      const ownedLayer = window.L.geoJSON(ownedDoc, {
        style: {
          color: MAP_COLORS.owned_stroke,
          fillColor: MAP_COLORS.owned_fill,
          weight: 2,
          opacity: 1,
          fillOpacity: 0.85,
        },
        onEachFeature: (feat, layer) => {
          const p = feat.properties || {};
          layer.bindPopup(_renderOwnedTractPopup(p));
        },
      });

      const producingLayer = window.L.geoJSON(producingDoc, {
        style: {
          color: MAP_COLORS.producing_stroke,
          fillColor: MAP_COLORS.producing_fill,
          weight: 0.6,
          opacity: 0.55,
          fillOpacity: 0.35,
        },
        onEachFeature: (feat, layer) => {
          const p = feat.properties || {};
          layer.bindPopup(_renderProducingLeasePopup(p));
        },
      });

      // Well laterals — drawn as two stacked Leaflet GeoJSON layers so we
      // get a halo effect: wide white line under a thin dark line. Reads
      // as a crisp lateral against any busy backdrop.
      const wellLateralsHalo = window.L.geoJSON(wellLateralsDoc, {
        style: { color: "#ffffff", weight: 3.5, opacity: 0.9 },
        interactive: false,
      });
      const wellLateralsCore = window.L.geoJSON(wellLateralsDoc, {
        style: { color: MAP_COLORS.lateral_stroke, weight: 1.4, opacity: 1 },
        onEachFeature: (feat, layer) => {
          const p = feat.properties || {};
          layer.bindPopup(_renderWellLateralPopup(p));
        },
      });
      // Group them so layer toggle controls both at once
      const wellLateralsLayer = window.L.layerGroup([
        wellLateralsHalo,
        wellLateralsCore,
      ]);

      const spacingLayer = window.L.geoJSON(spacingDoc, {
        style: {
          color: MAP_COLORS.spacing_stroke,
          weight: 1.6,
          opacity: 0.95,
          fillOpacity: 0,
          dashArray: "5,4",
        },
        onEachFeature: (feat, layer) => {
          layer.bindPopup(_renderOccPopup("Spacing unit", feat.properties));
        },
      });

      const poolingLayer = window.L.geoJSON(poolingDoc, {
        style: {
          color: MAP_COLORS.pooling_stroke,
          weight: 2.1,
          opacity: 0.95,
          fillOpacity: 0,
          dashArray: "7,4",
        },
        onEachFeature: (feat, layer) => {
          layer.bindPopup(_renderOccPopup("Pooling unit", feat.properties));
        },
      });

      // Drilling permits: combine surface-hole polygons (visible at deep
      // zoom only) with circle markers at the surface point (visible at AOI
      // zoom). The polygons add nothing visible at the default extent, so
      // the points are what actually communicate "here are the permits."
      const permitsPolygons = window.L.geoJSON(permitsDoc, {
        style: {
          color: MAP_COLORS.permit_stroke,
          fillColor: MAP_COLORS.permit_fill,
          weight: 1.2,
          opacity: 0.85,
          fillOpacity: 0.35,
        },
        onEachFeature: (feat, layer) => {
          layer.bindPopup(_renderOccPopup("Drilling permit", feat.properties));
        },
      });
      // Spread markers that share a surface location so they don't render
      // on top of each other. CHIQUITA 22-10 and QUARTER CIRCLE S 22-34
      // (same Mewbourne pad at 22-13N-23W) are 11 m apart and would otherwise
      // occlude one another; same goes for other multi-bore pads.
      _spreadCoincidentPoints(permitsPointsDoc.features, 35);

      // Derive lateral trajectory lines: a thin orange line from each
      // permit's surface marker to the inferred BHL section centroid, plus
      // a compass direction (North / South / NorthEast / etc.) for the
      // popup. Only fires when the well name encodes <SHL>-<BHL> sections.
      const _sectionCentroids = _buildSectionCentroidLookup([
        producingDoc, spacingDoc, poolingDoc, ownedDoc,
      ]);
      const _trajectoryFeats = [];
      for (const feat of permitsPointsDoc.features) {
        const t = _deriveLateralTrajectory(feat, _sectionCentroids);
        if (!t) continue;
        _trajectoryFeats.push(t);
        // Stash direction back onto the permit point so its popup can show it
        feat.properties.direction = t.properties.direction;
        feat.properties.bhl_section = t.properties.bhl_section;
        feat.properties.surface_section = t.properties.surface_section;
      }
      const permitsTrajectories = window.L.geoJSON(
        { type: "FeatureCollection", features: _trajectoryFeats },
        {
          style: {
            color: MAP_COLORS.permit_stroke,
            weight: 2,
            opacity: 0.85,
            dashArray: "6,5",
          },
          onEachFeature: (feat, layer) => {
            const p = feat.properties || {};
            layer.bindTooltip(
              p.well_name +
                " · " +
                (p.direction || "") +
                " (to §" +
                p.bhl_section +
                ")",
              { sticky: true, className: "permit-tooltip" }
            );
          },
        }
      );

      const permitsPoints = window.L.geoJSON(permitsPointsDoc, {
        pointToLayer: (feat, latlng) =>
          window.L.circleMarker(latlng, {
            radius: 6,
            color: MAP_COLORS.permit_stroke,
            fillColor: MAP_COLORS.permit_fill,
            weight: 1.5,
            opacity: 1,
            fillOpacity: 0.85,
          }),
        onEachFeature: (feat, layer) => {
          const p = feat.properties || {};
          layer.bindPopup(_renderOccPopup("Drilling permit", p));
          // Always-visible label so a buyer can identify the well at AOI
          // zoom without clicking. Truncated to keep the map tidy.
          if (p.well_name) {
            const label =
              p.well_name.length > 28
                ? p.well_name.slice(0, 26) + "…"
                : p.well_name;
            layer.bindTooltip(label, {
              permanent: false,
              direction: "top",
              offset: [0, -6],
              className: "permit-tooltip",
            });
          }
        },
      });
      const permitsLayer = window.L.layerGroup([
        permitsPolygons,
        permitsTrajectories,
        permitsPoints,
      ]);

      const completionsLayer = window.L.geoJSON(completionsDoc, {
        pointToLayer: (feat, latlng) =>
          window.L.circleMarker(latlng, {
            radius: 4,
            color: MAP_COLORS.completion_stroke,
            fillColor: MAP_COLORS.completion_fill,
            weight: 1,
            opacity: 1,
            fillOpacity: 0.85,
          }),
        onEachFeature: (feat, layer) => {
          layer.bindPopup(_renderOccPopup("Completion", feat.properties));
        },
      });

      // Leasing pressure — section-level choropleth colored by 24-month
      // lease count. Opacity scales 0 → 0.7 across the count range so a
      // section with 1 lease barely tints purple, 300+ leases reads as
      // intense violet. Off by default to keep the first impression
      // uncluttered; buyers opt in via the layer toggle.
      let leasingLayer = null;
      if (leasingDoc) {
        leasingLayer = window.L.geoJSON(leasingDoc, {
          style: (feat) => {
            const n = (feat.properties || {}).leases_24mo || 0;
            const op = Math.min(0.7, 0.08 + n / 320);
            return {
              color: MAP_COLORS.leasing_stroke,
              fillColor: MAP_COLORS.leasing_fill,
              weight: 0.4,
              opacity: 0.5,
              fillOpacity: op,
            };
          },
          onEachFeature: (feat, layer) => {
            layer.bindPopup(_renderLeasingPopup(feat.properties));
          },
        });
      }

      // Add layers to the map. Defaults shown on first load (matches the
      // QGIS export — every layer visible). Owned tracts last so it's on
      // top of the Leaflet stack.
      if (countyOutlines) countyOutlines.addTo(map);
      producingLayer.addTo(map);
      spacingLayer.addTo(map);
      poolingLayer.addTo(map);
      permitsLayer.addTo(map);
      completionsLayer.addTo(map);
      wellLateralsLayer.addTo(map);
      ownedLayer.addTo(map);
      // Note: leasingLayer is intentionally NOT addTo'd here — off by
      // default to keep the first impression uncluttered.

      // ---- Layer control ----
      const overlays = {
        "Owned tracts": ownedLayer,
        "Well laterals": wellLateralsLayer,
        "Completions (OCC)": completionsLayer,
        "Drilling permits (OCC)": permitsLayer,
        "Pooling units (OCC)": poolingLayer,
        "Spacing units (OCC)": spacingLayer,
        "Producing leases": producingLayer,
      };
      if (leasingLayer) overlays["Leasing pressure (24 mo)"] = leasingLayer;
      if (countyOutlines) overlays["County outlines"] = countyOutlines;
      if (plssLayer) overlays["PLSS grid (BLM)"] = plssLayer;

      window.L.control
        .layers(
          {
            "Light cadastral": cartoLight,
            "Satellite (Esri)": esriImagery,
          },
          overlays,
          { position: "topright", collapsed: false }
        )
        .addTo(map);

      // Fit to owned-tracts extent on first load
      try {
        map.fitBounds(ownedLayer.getBounds(), {
          padding: [40, 40],
          maxZoom: 11,
        });
      } catch (e) {
        // already centered
      }
    } catch (err) {
      renderError(root, err);
    }
  }

  // ---- Lateral-trajectory derivation for OCC drilling permits ----
  //
  // Many Mewbourne / OCC well names encode the lateral path as
  // "<SHL section>-<BHL section>" or "<SHL section>/<BHL section>" (e.g.
  // "CHIQUITA 22-10" = surface section 22 → bottom-hole section 10).
  // Combined with the legal description's township-range, we can derive an
  // approximate lateral trajectory and a compass direction for each well.
  //
  // _buildSectionCentroidLookup walks a list of polygon FeatureCollections
  // and indexes section centroids by (section, township, range). Used to
  // resolve a parsed BHL section to a coordinate.
  function _buildSectionCentroidLookup(featureCollections) {
    const lookup = new Map();
    for (const fc of featureCollections) {
      if (!fc || !fc.features) continue;
      for (const f of fc.features) {
        const p = f.properties || {};
        const legal = p.legal || p.str || "";
        const m = legal.match(/^(\d{1,2})-(\d{1,2}N)-(\d{1,2}W)/);
        if (!m) continue;
        const key = parseInt(m[1], 10) + "|" + m[2] + "|" + m[3];
        if (lookup.has(key)) continue;
        const c = _averageVertices(f.geometry);
        if (c) lookup.set(key, c);
      }
    }
    return lookup;
  }

  function _averageVertices(geom) {
    let coords = null;
    if (!geom) return null;
    if (geom.type === "Polygon") coords = geom.coordinates[0];
    else if (geom.type === "MultiPolygon") coords = geom.coordinates[0][0];
    else return null;
    if (!coords || coords.length === 0) return null;
    let sx = 0, sy = 0;
    for (const [x, y] of coords) { sx += x; sy += y; }
    return [sx / coords.length, sy / coords.length];
  }

  // Standard PLSS township section numbering snakes: row 1 (north, sections
  // 1-6) runs east→west, row 2 (sections 7-12) runs west→east, etc.
  function _sectionRowCol(sec) {
    if (sec < 1 || sec > 36) return null;
    const row = Math.floor((sec - 1) / 6) + 1;        // 1 = north
    const pos = sec - (row - 1) * 6;                  // 1..6 within row
    const col = row % 2 === 0 ? pos : 7 - pos;        // 1 = west
    return [row, col];
  }

  function _compassDirection(surfSec, bhlSec) {
    const a = _sectionRowCol(surfSec), b = _sectionRowCol(bhlSec);
    if (!a || !b) return null;
    const dRow = b[0] - a[0];   // positive = south
    const dCol = b[1] - a[1];   // positive = east
    if (dRow === 0 && dCol === 0) return null;
    const ns = dRow < 0 ? "North" : dRow > 0 ? "South" : "";
    const ew = dCol > 0 ? "East" : dCol < 0 ? "West" : "";
    return ns && ew ? ns + ew.toLowerCase() : ns || ew;
  }

  // Returns a LineString feature from the permit's (possibly spread)
  // surface coords to the BHL section centroid, with direction encoded in
  // the properties. Returns null if the well name doesn't parse or the BHL
  // centroid isn't known.
  function _deriveLateralTrajectory(permitFeat, sectionCentroids) {
    const p = permitFeat.properties || {};
    const legal = p.legal || "";
    const wellName = p.well_name || "";
    const m1 = legal.match(/^(\d{1,2})-(\d{1,2}N)-(\d{1,2}W)/);
    if (!m1) return null;
    const surfSec = parseInt(m1[1], 10);
    const twp = m1[2];
    const rng = m1[3];
    const m2 = wellName.match(/\b(\d{1,2})\s*[-/]\s*(\d{1,2})\b/);
    if (!m2) return null;
    const a = parseInt(m2[1], 10), b = parseInt(m2[2], 10);
    if (surfSec !== a && surfSec !== b) return null;
    const bhlSec = (a === surfSec) ? b : a;
    if (bhlSec === surfSec) return null;
    const bhl = sectionCentroids.get(bhlSec + "|" + twp + "|" + rng);
    if (!bhl) return null;
    return {
      type: "Feature",
      properties: {
        well_name: p.well_name,
        api_number: p.api_number,
        operator: p.operator,
        surface_section: surfSec,
        bhl_section: bhlSec,
        direction: _compassDirection(surfSec, bhlSec),
      },
      geometry: {
        type: "LineString",
        coordinates: [permitFeat.geometry.coordinates, bhl],
      },
    };
  }

  // When two or more permit/well points share the same surface location
  // (multi-bore Mewbourne pads, for example), their Leaflet markers stack on
  // top of each other and only the topmost is visible/clickable. This walks
  // the feature collection, groups features whose lat/lon agrees to ~10 m,
  // and applies a small radial offset so each becomes individually visible
  // at AOI zoom — while still telling the truth that they share a pad.
  //
  // Mutates `features` in place. Coordinates are in [lon, lat] order.
  function _spreadCoincidentPoints(features, spreadMeters) {
    const groups = new Map();
    for (const f of features) {
      if (!f || !f.geometry || f.geometry.type !== "Point") continue;
      const [lon, lat] = f.geometry.coordinates;
      const key = lat.toFixed(4) + "," + lon.toFixed(4); // ~10 m grid
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(f);
    }
    const mPerDegLat = 111320;
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const baseLat = group[0].geometry.coordinates[1];
      const mPerDegLon = mPerDegLat * Math.cos((baseLat * Math.PI) / 180);
      const dLat = spreadMeters / mPerDegLat;
      const dLon = spreadMeters / mPerDegLon;
      group.forEach((f, i) => {
        const angle = (2 * Math.PI * i) / group.length;
        const [lon, lat] = f.geometry.coordinates;
        f.geometry.coordinates = [
          lon + dLon * Math.cos(angle),
          lat + dLat * Math.sin(angle),
        ];
      });
    }
  }

  // Popup renderers — return HTML strings. Kept compact so the popup body
  // doesn't dominate small displays.

  function _renderOwnedTractPopup(p) {
    const parts = [];
    parts.push(`<div class="map-pop__title">${p.tract_label || p.str}</div>`);
    parts.push(
      `<div class="map-pop__meta">${p.county} &middot; ${p.str} &middot; ${
        p.type_summary || ""
      }</div>`
    );
    const lines = [];
    if (p.mineral_count) {
      lines.push(
        `<dt>Mineral</dt><dd>${p.mineral_count} tract${
          p.mineral_count === 1 ? "" : "s"
        } &middot; ${formatNumber(p.total_nra, { decimals: 1 })} NRA</dd>`
      );
    }
    if (p.total_nma) {
      lines.push(
        `<dt>NMA</dt><dd>${formatNumber(p.total_nma, { decimals: 1 })}</dd>`
      );
    }
    if (p.orri_count) {
      const detail =
        (p.orri_hbp_count ? p.orri_hbp_count + " HBP" : "") +
        (p.orri_hbp_count && p.orri_nonhbp_count ? " &middot; " : "") +
        (p.orri_nonhbp_count ? p.orri_nonhbp_count + " non-HBP" : "");
      lines.push(`<dt>ORRI</dt><dd>${p.orri_count} (${detail})</dd>`);
    }
    if (p.deal_names && p.deal_names.length) {
      lines.push(`<dt>Deal</dt><dd>${p.deal_names.join(", ")}</dd>`);
    }
    if (lines.length) {
      parts.push(`<dl class="map-pop__rows">${lines.join("")}</dl>`);
    }
    parts.push(
      `<a class="map-pop__link" href="tracts.html?county=${encodeURIComponent(
        p.county
      )}">View tracts in ${p.county} &rarr;</a>`
    );
    return parts.join("");
  }

  function _renderProducingLeasePopup(p) {
    const lines = [];
    if (p.operator) lines.push(`<dt>Operator</dt><dd>${p.operator}</dd>`);
    if (p.reservoir) lines.push(`<dt>Reservoir</dt><dd>${p.reservoir}</dd>`);
    if (p.county) lines.push(`<dt>County</dt><dd>${p.county}</dd>`);
    if (p.legal) lines.push(`<dt>Legal</dt><dd>${p.legal}</dd>`);
    if (p.first_production)
      lines.push(`<dt>First prod</dt><dd>${p.first_production}</dd>`);
    if (p.last_production)
      lines.push(`<dt>Last prod</dt><dd>${p.last_production}</dd>`);
    return (
      `<div class="map-pop__title">${p.lease_name || "Producing lease"}</div>` +
      (lines.length ? `<dl class="map-pop__rows">${lines.join("")}</dl>` : "")
    );
  }

  function _renderWellLateralPopup(p) {
    const lines = [];
    if (p.operator) lines.push(`<dt>Operator</dt><dd>${p.operator}</dd>`);
    if (p.well_status) lines.push(`<dt>Status</dt><dd>${p.well_status}</dd>`);
    if (p.well_type) lines.push(`<dt>Type</dt><dd>${p.well_type}</dd>`);
    if (p.spud_date) lines.push(`<dt>Spud</dt><dd>${p.spud_date}</dd>`);
    if (p.lateral_length_ft)
      lines.push(
        `<dt>Lateral</dt><dd>${formatNumber(p.lateral_length_ft)} ft</dd>`
      );
    if (p.total_depth_ft)
      lines.push(`<dt>TD</dt><dd>${formatNumber(p.total_depth_ft)} ft</dd>`);
    if (p.api_number) lines.push(`<dt>API</dt><dd>${p.api_number}</dd>`);
    return (
      `<div class="map-pop__title">${p.well_name || "Well lateral"}</div>` +
      (lines.length ? `<dl class="map-pop__rows">${lines.join("")}</dl>` : "")
    );
  }

  function _renderLeasingPopup(p) {
    const parts = [];
    parts.push(`<div class="map-pop__title">Section ${p.section_legal}</div>`);
    parts.push(
      `<div class="map-pop__meta">${p.county || ""} County &middot; leasing activity</div>`
    );
    const rows = [];
    rows.push(
      `<dt>Total leases</dt><dd>${formatNumber(p.total_leases)}</dd>`
    );
    rows.push(
      `<dt>Last 24 mo</dt><dd>${formatNumber(p.leases_24mo)}</dd>`
    );
    rows.push(
      `<dt>Last 12 mo</dt><dd>${formatNumber(p.leases_12mo)}</dd>`
    );
    if (p.latest_recording) {
      rows.push(
        `<dt>Latest recording</dt><dd>${p.latest_recording.slice(0, 10)}</dd>`
      );
    }
    parts.push(`<dl class="map-pop__rows">${rows.join("")}</dl>`);
    // Top lessees as a sub-list — operator names only, lessor names are
    // intentionally suppressed for privacy on a public-facing map.
    if (Array.isArray(p.top_lessees) && p.top_lessees.length) {
      parts.push(
        `<div class="map-pop__meta" style="margin-top:6px">Top lessees</div>`
      );
      const sub = p.top_lessees
        .map(
          (l) =>
            `<dt>${(l.name || "").slice(0, 32)}</dt><dd>${formatNumber(
              l.count
            )}</dd>`
        )
        .join("");
      parts.push(`<dl class="map-pop__rows">${sub}</dl>`);
    }
    return parts.join("");
  }

  function _renderOccPopup(kind, p) {
    const lines = [];
    if (p.operator) lines.push(`<dt>Operator</dt><dd>${p.operator}</dd>`);
    if (p.applicant) lines.push(`<dt>Applicant</dt><dd>${p.applicant}</dd>`);
    if (p.cause_number)
      lines.push(`<dt>Cause</dt><dd>${p.cause_number}</dd>`);
    if (p.order_number)
      lines.push(`<dt>Order</dt><dd>${p.order_number}</dd>`);
    if (p.approval_date)
      lines.push(`<dt>Approval</dt><dd>${p.approval_date}</dd>`);
    if (p.completion_date)
      lines.push(`<dt>Completion</dt><dd>${p.completion_date}</dd>`);
    if (p.spud_date) lines.push(`<dt>Spud</dt><dd>${p.spud_date}</dd>`);
    if (p.purpose) lines.push(`<dt>Purpose</dt><dd>${p.purpose}</dd>`);
    if (p.well_type) lines.push(`<dt>Well type</dt><dd>${p.well_type}</dd>`);
    if (p.county) lines.push(`<dt>County</dt><dd>${p.county}</dd>`);
    if (p.legal) lines.push(`<dt>Legal</dt><dd>${p.legal}</dd>`);
    // Lateral direction (derived from <SHL>-<BHL> well-name pattern)
    if (p.direction && p.bhl_section) {
      lines.push(
        `<dt>Direction</dt><dd>${p.direction} (toward §${p.bhl_section})</dd>`
      );
    }
    return (
      `<div class="map-pop__title">${kind}${
        p.well_name ? " &middot; " + p.well_name : ""
      }</div>` +
      (lines.length ? `<dl class="map-pop__rows">${lines.join("")}</dl>` : "")
    );
  }

  // -------------------------------------------------------------------------
  // Export
  // -------------------------------------------------------------------------

  window.wab = {
    loadJSON,
    formatNumber,
    formatCurrency,
    formatPercent,
    formatDate,
    formatStatus,
    initIndex,
    initTracts,
    initTract,
    initActivity,
    initTownships,
    initWells,
    initMap,
  };
})();
