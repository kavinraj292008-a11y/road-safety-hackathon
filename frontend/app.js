/* RoadRisk AI — Editorial Cartographic Intelligence Frontend
 * Plain JavaScript; every metric is fetched directly from /api/*.
 * All data text is inserted via textContent only (no unsafe HTML injection).
 */
(() => {
'use strict';

// =========================================================
// CORE HELPERS
// =========================================================
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return n;
}

function svgIcon(paths, size = 15) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.75');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  for (const d of (Array.isArray(paths) ? paths : [paths])) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    s.appendChild(p);
  }
  return s;
}

const ICONS = {
  expand: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
  download: ['M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  info: ['M12 16v-4', 'M12 8h.01', 'M22 12A10 10 0 112 12a10 10 0 0120 0z'],
  arrowRight: ['M5 12h14', 'M13 5l7 7-7 7'],
  alert: ['M12 9v4', 'M12 17h.01', 'M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z']
};

const nf = new Intl.NumberFormat('en-IN');
const fInt = v => (v == null || Number.isNaN(Number(v))) ? '–' : nf.format(Math.round(Number(v)));
const f1 = v => (v == null || Number.isNaN(Number(v))) ? '–' : Number(v).toFixed(1);
const f2 = v => (v == null || Number.isNaN(Number(v))) ? '–' : Number(v).toFixed(2);
const fPct = v => (v == null || Number.isNaN(Number(v))) ? '–' : (Number(v) > 0 ? '+' : '') + Number(v).toFixed(1) + '%';
const fPct0 = v => (v == null || Number.isNaN(Number(v))) ? '–' : (Number(v) > 0 ? '+' : '') + Number(v).toFixed(0) + '%';
const fCr = rs => (rs == null || Number.isNaN(Number(rs))) ? '–' : '₹' + (Number(rs) / 1e7).toFixed(2) + ' Cr';

function friendlyScenario(key) {
  const map = {
    equal_weights: 'Equal weights',
    outcomes_only: 'Outcomes only (burden + severity)',
    burden_heavy: 'Burden-heavy (50%)',
    severity_heavy: 'Severity-heavy (50%)',
    without_hazard_locations: 'Without hazard locations',
    without_trend: 'Without recent trend',
    access_as_v0_1: 'Access weight as v0.1 (15%)'
  };
  return map[key] || key.replace(/_/g, ' ');
}

function cleanVehLabel(s) {
  return String(s || '')
    .replace('Car / Jeep / Taxi / Van / Tempo / LMV', 'Car / Jeep / Taxi / LMV')
    .replace('Auto rickshaw / Three wheeler', 'Auto-rickshaw / 3W')
    .replace('Two-wheeler riders/pillions', 'Two-wheeler riders')
    .replace('NH under State PWD', 'NH (State PWD)')
    .replace('TOTAL', 'All vehicles');
}

async function api(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(path + ' returned ' + r.status);
  return r.json();
}

// Lifecycle queues
const PENDING = [];
const CLEANUPS = [];
const later = fn => PENDING.push(fn);
const onCleanup = fn => CLEANUPS.push(fn);

function runCleanups() {
  while (CLEANUPS.length) {
    const fn = CLEANUPS.pop();
    try { fn(); } catch (_) {}
  }
}

// =========================================================
// MODAL LIGHTBOX
// =========================================================
const modalEl = document.getElementById('modal');
const modalTitle = document.getElementById('modal-title');
const modalMeta = document.getElementById('modal-meta');
const modalBody = document.getElementById('modal-body');
let modalCleanup = null;

function closeModal() {
  if (modalCleanup) { try { modalCleanup(); } catch (_) {} modalCleanup = null; }
  modalBody.replaceChildren();
  modalEl.hidden = true;
}

function openModal(title, meta, buildContent) {
  closeModal();
  modalTitle.textContent = title || '';
  modalMeta.textContent = meta || '';
  modalEl.hidden = false;
  const res = buildContent(modalBody);
  if (typeof res === 'function') modalCleanup = res;
}

document.getElementById('modal-close').addEventListener('click', closeModal);
modalEl.querySelector('.modal-backdrop').addEventListener('click', closeModal);
window.addEventListener('keydown', e => { if (e.key === 'Escape' && !modalEl.hidden) closeModal(); });

// =========================================================
// EDITORIAL UI PRIMITIVES
// =========================================================
function stampBand(b) {
  return el('span', { class: 'stamp ' + ({ High: 'stamp-high', Medium: 'stamp-medium' }[b] || 'stamp-lower'), text: b });
}
function stampEv(level) {
  const w = String(level || '').split(' ')[0];
  return el('span', { class: 'stamp ' + ({ Documented: 'stamp-doc', Indicated: 'stamp-ind', Hypothesis: 'stamp-hyp' }[w] || 'stamp-neutral'), text: level || 'n/a' });
}
function stampConf(c) {
  return el('span', { class: 'stamp stamp-neutral', text: 'Conf: ' + (c || 'n/a') });
}

function editorialAlert(tag, text, kind = '') {
  return el('div', { class: 'editorial-alert' + (kind ? ' alert-' + kind : '') },
    el('div', {},
      tag && el('span', { class: 'alert-tag', text: tag }),
      el('div', { text })
    )
  );
}

function selectCtrl(options, value, onchange, label) {
  return el('select', { 'aria-label': label || 'filter', onchange: e => onchange(e.target.value) },
    options.map(o => el('option', { value: o.v, selected: o.v === value ? true : null }, o.t)));
}

// =========================================================
// PLOTLY PALETTE & BORDERLESS FIGURE WRAPPER
// =========================================================
const PAL = {
  ink: '#0E1B2A',
  navy: '#1D3557',
  red: '#B1261E',
  redSoft: '#D87A74',
  amber: '#A35507',
  teal: '#13605B',
  slate: '#5F6B78',
  stone: '#C6BEAE',
  stoneSoft: '#DDD6C7',
  grid: '#E0D9CA',
  axis: '#BFB6A4'
};

function mergeLayout(extra, width, height) {
  const safeW = Math.max(240, Math.floor(width || 480));
  const out = Object.assign({
    autosize: true,
    width: safeW,
    height: height || 320,
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'IBM Plex Sans, system-ui, sans-serif', size: 11.5, color: '#2E3B4A' },
    hoverlabel: { bgcolor: '#0E1B2A', bordercolor: '#0E1B2A', font: { color: '#F6F3EC', size: 12, family: 'IBM Plex Sans, sans-serif' } },
    margin: { l: 54, r: 22, t: 18, b: 44 },
    legend: { orientation: 'h', x: 0, y: 1.13, xanchor: 'left', bgcolor: 'rgba(0,0,0,0)', font: { size: 11, color: '#2E3B4A' } },
    xaxis: { gridcolor: PAL.grid, zerolinecolor: PAL.axis, linecolor: PAL.axis, automargin: true },
    yaxis: { gridcolor: PAL.grid, zerolinecolor: PAL.axis, linecolor: PAL.axis, automargin: true }
  }, extra || {});

  out.margin = Object.assign({ l: 54, r: 22, t: 18, b: 44 }, (extra && extra.margin) || {});
  out.xaxis = Object.assign({ gridcolor: PAL.grid, zerolinecolor: PAL.axis, linecolor: PAL.axis, automargin: true }, (extra && extra.xaxis) || {});
  out.yaxis = Object.assign({ gridcolor: PAL.grid, zerolinecolor: PAL.axis, linecolor: PAL.axis, automargin: true }, (extra && extra.yaxis) || {});
  if (extra && extra.yaxis2) {
    out.yaxis2 = Object.assign({ overlaying: 'y', side: 'right', showgrid: false, automargin: true }, extra.yaxis2);
  }
  if (extra && extra.legend) {
    out.legend = Object.assign({ orientation: 'h', x: 0, y: 1.13, xanchor: 'left', bgcolor: 'rgba(0,0,0,0)' }, extra.legend);
  }
  return out;
}

function renderPlot(div, spec, opts) {
  opts = opts || {};
  const h = opts.height || 320;
  const drawAtWidth = w => {
    const safeW = Math.max(240, Math.floor(w));
    const built = typeof spec === 'function' ? spec(safeW) : spec;
    const layout = mergeLayout(built.layout, safeW, h);
    Plotly.newPlot(div, built.data, layout, { displayModeBar: false, responsive: false }).then(() => {
      if (built.onClick && typeof div.on === 'function') {
        div.on('plotly_click', built.onClick);
      }
    });
  };

  requestAnimationFrame(() => {
    const shell = div.parentElement || div;
    const w = shell.clientWidth || div.clientWidth || 520;
    drawAtWidth(w);

    if (typeof ResizeObserver !== 'undefined') {
      let timer = null;
      let lastW = Math.floor(w);
      const ro = new ResizeObserver(entries => {
        const nw = Math.floor((entries[0] && entries[0].contentRect.width) || shell.clientWidth || 0);
        if (nw < 180 || Math.abs(nw - lastW) < 4) return;
        lastW = nw;
        clearTimeout(timer);
        timer = setTimeout(() => {
          try { Plotly.relayout(div, { width: nw }); } catch (_) {}
        }, 70);
      });
      ro.observe(shell);
      onCleanup(() => { clearTimeout(timer); ro.disconnect(); try { Plotly.purge(div); } catch (_) {} });
    } else {
      onCleanup(() => { try { Plotly.purge(div); } catch (_) {} });
    }
  });
}

function figureBlock(o, buildSpec) {
  const height = o.height || 310;
  const plotDiv = el('div', { class: 'plot', role: 'img', 'aria-label': o.title, style: 'height:' + height + 'px' });
  const shell = el('div', { class: 'plot-shell' }, plotDiv);
  const fullMeta = [o.units, o.period, o.granularity, o.source ? 'Source: ' + o.source : ''].filter(Boolean).join(' · ');

  const tools = el('div', { class: 'figure-tools' },
    el('button', {
      class: 'icon-btn', type: 'button', title: fullMeta, 'aria-label': 'Source and notes for ' + o.title,
      onclick: () => openModal(o.title, 'Figure metadata & source', body => {
        body.append(el('p', { style: 'margin:0;font-size:13.5px;color:#2E3B4A', text: fullMeta }));
        if (o.note) body.append(el('p', { style: 'margin:10px 0 0;font-size:12.5px;color:#5F6B78', text: o.note }));
      })
    }, svgIcon(ICONS.info, 14)),
    el('button', {
      class: 'icon-btn', type: 'button', title: 'Download PNG', 'aria-label': 'Download ' + o.title + ' PNG',
      onclick: () => {
        const fn = (o.title || 'figure').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        Plotly.downloadImage(plotDiv, { format: 'png', width: 1200, height: 680, scale: 2, filename: fn });
      }
    }, svgIcon(ICONS.download, 14)),
    el('button', {
      class: 'icon-btn', type: 'button', title: 'Expand figure', 'aria-label': 'Expand ' + o.title,
      onclick: () => openModal(o.title, fullMeta, body => {
        const mPlot = el('div', { class: 'plot', style: 'height:520px;width:100%' });
        const mShell = el('div', { class: 'plot-shell' }, mPlot);
        body.append(mShell);
        if (o.note) body.append(el('p', { class: 'figure-caption', text: o.note }));
        requestAnimationFrame(() => {
          const mw = Math.max(300, Math.floor(mShell.clientWidth || 920));
          const built = buildSpec(mw);
          Plotly.newPlot(mPlot, built.data, mergeLayout(built.layout, mw, 520), { displayModeBar: true, displaylogo: false, modeBarButtonsToRemove: ['lasso2d', 'select2d'] });
        });
        return () => { try { Plotly.purge(mPlot); } catch (_) {} };
      })
    }, svgIcon(ICONS.expand, 14))
  );

  const cls = 'figure' + (o.subtle ? ' figure-subtle' : '');
  const head = el('div', { class: 'figure-head' },
    el('div', {},
      o.kicker && el('p', { class: 'figure-kicker', text: o.kicker }),
      el('h3', { class: 'figure-title', text: o.title }),
      o.sub && el('p', { class: 'figure-sub', text: o.sub })
    ),
    o.controls ? el('div', { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap' }, o.controls, tools) : tools
  );

  const captionText = [o.note, o.source ? 'Source: ' + o.source : ''].filter(Boolean).join(' — ');
  const node = el('figure', { class: cls, style: 'margin:0' },
    head,
    shell,
    captionText && el('figcaption', { class: 'figure-caption', text: captionText })
  );

  later(() => {
    try { renderPlot(plotDiv, buildSpec, { height }); }
    catch (e) { plotDiv.textContent = 'Chart unavailable: ' + e.message; }
  });
  return { node, redraw: () => renderPlot(plotDiv, buildSpec, { height }) };
}

// =========================================================
// EDITORIAL LEDGER TABLE (NO BOX, OPTIONAL PAGINATION)
// =========================================================
function ledgerTable(cols, rows, opts) {
  opts = opts || {};
  let sortKey = opts.sortKey || null;
  let dir = opts.sortDir || 1;
  let pageSize = opts.pageSize || 0;
  let pageIdx = 0;

  const table = el('table', { class: 'ledger' });
  const wrap = el('div', { class: 'ledger-wrap' }, table);
  const pager = el('div', { class: 'pager' });
  const container = el('div', {}, wrap, pageSize ? pager : null);

  const render = () => {
    const data = rows.slice();
    if (sortKey) {
      data.sort((a, b) => {
        const x = a[sortKey], y = b[sortKey];
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir;
      });
    }
    const total = data.length;
    const totalPages = pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
    if (pageIdx >= totalPages) pageIdx = totalPages - 1;
    const slice = pageSize ? data.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize) : data;

    table.replaceChildren(
      el('thead', {}, el('tr', {}, cols.map(c => el('th', {
        class: (c.num ? 'num ' : '') + (c.sortable === false ? '' : 'sortable'),
        onclick: c.sortable === false ? null : () => {
          if (sortKey === c.key) dir = -dir; else { sortKey = c.key; dir = c.num && c.defaultDesc ? -1 : 1; }
          pageIdx = 0;
          render();
        }
      }, c.label + (sortKey === c.key ? (dir > 0 ? ' ↑' : ' ↓') : ''))))),
      el('tbody', {}, slice.length ? slice.map(r => el('tr', {
        class: (opts.onRow ? 'clickable ' : '') + (opts.selectedKey && r[opts.selectedKey.k] === opts.selectedKey.v() ? 'sel' : ''),
        onclick: opts.onRow ? () => { opts.onRow(r); render(); } : null
      }, cols.map(c => el('td', { class: c.num ? 'num' : '' },
        c.render ? c.render(r) : (c.fmt ? c.fmt(r[c.key]) : (r[c.key] == null || r[c.key] === '' ? '–' : String(r[c.key])))))))
        : [el('tr', {}, el('td', { colspan: String(cols.length), style: 'text-align:center;padding:24px;color:#5F6B78', text: 'No matching records.' }))])
    );

    if (pageSize) {
      const start = total ? pageIdx * pageSize + 1 : 0;
      const end = Math.min(total, (pageIdx + 1) * pageSize);
      pager.replaceChildren(
        el('span', { text: `Showing ${start}–${end} of ${total} records` }),
        el('div', { class: 'pager-controls' },
          el('button', { class: 'btn-flat', type: 'button', disabled: pageIdx <= 0, onclick: () => { pageIdx--; render(); }, text: '← Previous' }),
          el('span', { text: `${pageIdx + 1} / ${totalPages}` }),
          el('button', { class: 'btn-flat', type: 'button', disabled: pageIdx >= totalPages - 1, onclick: () => { pageIdx++; render(); }, text: 'Next →' })
        )
      );
    }
  };
  render();
  return { node: container, refresh: render };
}

// =========================================================
// MAP ENGINE (Leaflet + Muted Cartographic Base + Live OSM)
// =========================================================
const MAP_METRICS = {
  priority_score: { label: 'Priority score (0–100)', period: 'engine v0.2', fmt: f1 },
  rate_per_100: { label: 'Deaths / 100 crashes', period: '2021–2023 pooled', fmt: f1 },
  mean_annual_deaths: { label: 'Mean annual deaths', period: '2021–2023 mean', fmt: fInt },
  trend_recent_pct: { label: 'H1 trend (2025 vs 2023)', period: 'Jan–Jun prov.', fmt: fPct },
  hotspots_total: { label: '2023 field hotspots', period: '2023 survey', fmt: fInt }
};
const INFRA_METRICS = {
  none: { label: 'Outline only (no choropleth)', period: '', fmt: f1 },
  major_road_km_per_100km2: { label: 'Major road density (km/100 km²)', period: 'OSM 2026-12', fmt: f1 },
  pct_major_road_gt10km_from_hospital: { label: 'Road >10 km to hospital (%)', period: 'OSM 2026-12', fmt: f1 },
  hospitals_mapped: { label: 'Mapped hospitals', period: 'OSM 2026-12', fmt: fInt },
  rest_areas_mapped: { label: 'Mapped rest areas', period: 'OSM 2026-12', fmt: fInt }
};

const RAMP_RISK = ['#F2E6D8', '#E9C3A8', '#DC8E75', '#C64D3E', '#8F1D17'];
const RAMP_TEAL = ['#EDF3F2', '#C5DCD9', '#8ABBB5', '#428D85', '#13605B'];

function breaksFor(vals) {
  const v = vals.filter(x => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return [];
  return [0.2, 0.4, 0.6, 0.8].map(q => v[Math.min(v.length - 1, Math.floor(q * v.length))]);
}
function colorFor(val, br, ramp) {
  if (val == null || Number.isNaN(val)) return '#E2DCCF';
  let i = 0; while (i < br.length && val > br[i]) i++;
  return ramp[i];
}

// =========================================================
// GLOBAL STATE
// =========================================================
let SELECTED = null;

// =========================================================
// PAGE A: OVERVIEW — State Intelligence Briefing
// =========================================================
async function pageOverview() {
  const [o, iv] = await Promise.all([api('/api/overview'), api('/api/interventions?limit=500')]);
  const a = Object.fromEntries(o.annual.map(x => [x.year, x]));
  const j = o.jan_jun_deaths;
  const h1Chg = (j['2025'] / j['2024'] - 1) * 100;
  const h1Chg23 = (j['2025'] / j['2023'] - 1) * 100;
  const ys = o.yearly_series;

  const evCounts = {
    Documented: iv.items.filter(r => r.evidence_level.startsWith('Documented')).length,
    Indicated: iv.items.filter(r => r.evidence_level.startsWith('Indicated')).length,
    Hypothesis: iv.items.filter(r => r.evidence_level.startsWith('Hypothesis')).length
  };
  const naCount = iv.items.length - (evCounts.Documented + evCounts.Indicated + evCounts.Hypothesis);

  // Band 1: Editorial Briefing Hero
  const heroBand = el('section', { class: 'band band-rule-ink' },
    el('div', { class: 'wrap ov-hero' },
      el('div', {},
        el('p', { class: 'eyebrow eyebrow-red', text: 'Tamil Nadu Intelligence Briefing · Engine v' + o.engine.version }),
        el('h1', { class: 'display-title' },
          'Where heavy-vehicle risk concentrates — and ',
          el('em', { text: 'where evidence points first.' })
        ),
        el('p', { class: 'lead', text: 'A transparent, relative priority ranking of Tamil Nadu’s 37 map units built solely from verified MoRTH, Tamil Nadu Police (SCRB), Survey of India, and OpenStreetMap records. Final 2021–2023 totals are separated clearly from provisional 2024–2025 indicators.' }),
        el('div', { style: 'display:flex;flex-wrap:wrap;gap:14px 24px;margin-top:22px;align-items:center' },
          el('a', { class: 'btn-ink', href: '#/districts', text: 'Open District Risk Atlas →' }),
          el('a', { class: 'link-arrow', href: '#/heavy', text: '83.3% VRU truck-impact finding' }),
          el('a', { class: 'link-arrow', href: '#/interventions', text: 'Explore ' + iv.items.length + ' interventions' })
        )
      ),
      el('div', { class: 'ov-hero-stat' },
        el('span', { class: 'eyebrow', text: 'Final Official Total · Calendar Year 2023' }),
        el('div', { class: 'ov-big-num', text: fInt(a[2023].deaths) }),
        el('p', { class: 'ov-big-label', text: `road fatalities across ${fInt(a[2023].accidents)} crashes (${f1(a[2023].deaths_per_100_accidents)} deaths per 100 accidents)` }),
        el('div', { class: 'ov-sub-compare' },
          el('div', {},
            el('div', { class: 'ov-cmp-val', text: fInt(a[2024].deaths) }),
            el('div', { class: 'ov-cmp-meta', text: '2024 full year (provisional)' })
          ),
          el('div', {},
            el('div', { class: 'ov-cmp-val ' + (h1Chg < 0 ? 'text-teal' : 'text-red'), text: fInt(j['2025']) }),
            el('div', { class: 'ov-cmp-meta', text: `Jan–Jun 2025 prov. (${fPct(h1Chg)} vs H1 24)` })
          )
        )
      )
    )
  );

  // Band 2: Rule-divided horizontal evidence strip
  const pulseBand = el('section', { class: 'band band-flush' },
    el('div', { class: 'wrap' },
      el('div', { class: 'rule-metrics' },
        el('div', { class: 'rule-metric' },
          el('div', { class: 'm-label', text: '2023 Field Hotspots' }),
          el('div', { class: 'm-val', text: fInt(o.hotspots_2023.identified) }),
          el('div', { class: 'm-sub', text: `${fInt(o.hotspots_2023.funded)} funded (${fCr(o.hotspots_2023.rsf_amount_rs)} RSF)` })
        ),
        el('div', { class: 'rule-metric' },
          el('div', { class: 'm-label', text: 'NH Black Spots (2011–13)' }),
          el('div', { class: 'm-val', text: fInt(o.black_spots.nh_spots_2011_13) }),
          el('div', { class: 'm-sub', text: `${fInt(o.black_spots.fatalities)} fatalities · historical, no coords` })
        ),
        el('div', { class: 'rule-metric' },
          el('div', { class: 'm-label', text: 'NH Black Corridors (2023–25)' }),
          el('div', { class: 'm-val', text: fInt(o.black_spots.nh_black_corridors_2023_25_tamil_nadu) }),
          el('div', { class: 'm-sub', text: 'Continuous e-DAR stretches (LS Q.1878)' })
        ),
        el('div', { class: 'rule-metric' },
          el('div', { class: 'm-label', text: 'Ranked Map Units' }),
          el('div', { class: 'm-val', text: '37' }),
          el('div', { class: 'm-sub', text: 'Nagapattinam + Mayiladuthurai combined' })
        )
      )
    )
  );

  // Band 3: Asymmetric Feature Trend + Reading Notes
  let trendMode = 'counts';
  const toggleGroup = el('div', { class: 'text-toggle-group', role: 'tablist', 'aria-label': 'Trend chart metric' });
  const yearsClean = ys.map(r => String(r.year).replace('(P)', 'p'));
  const trendFig = figureBlock({
    kicker: 'Fig. 01 · Thirteen-Year Context',
    title: 'Road Trauma & Motorisation in Tamil Nadu (2012–2024)',
    sub: '2024 is provisional. Switch views to compare absolute deaths against fatality rate per 10,000 registered vehicles.',
    period: '2012–2024',
    granularity: 'State',
    source: 'TN Road Accident Analysis June 2025, Table 8',
    height: 360,
    controls: toggleGroup
  }, () => {
    if (trendMode === 'counts') {
      return {
        data: [
          {
            x: yearsClean, y: ys.map(r => r.total_accidents), type: 'bar', name: 'Accidents',
            marker: { color: ys.map(r => String(r.year).includes('2024') ? PAL.stoneSoft : PAL.stone), line: { width: 0 } },
            hovertemplate: '<b>%{x}</b><br>Accidents: %{y:,.0f}<extra></extra>'
          },
          {
            x: yearsClean, y: ys.map(r => r.fatalities), type: 'scatter', mode: 'lines+markers', name: 'Deaths (right axis)', yaxis: 'y2',
            line: { color: PAL.red, width: 2.5 },
            marker: { size: 6.5, color: ys.map(r => String(r.year).includes('2024') ? PAL.paper : PAL.red), line: { color: PAL.red, width: 2 } },
            hovertemplate: '<b>%{x}</b><br>Deaths: %{y:,.0f}<extra></extra>'
          }
        ],
        layout: {
          margin: { l: 58, r: 62, t: 36, b: 54 },
          xaxis: { type: 'category', tickmode: 'array', tickvals: yearsClean, ticktext: yearsClean, tickangle: -30, showgrid: false },
          yaxis: { title: { text: 'Total Accidents', font: { size: 11 } }, rangemode: 'tozero' },
          yaxis2: { title: { text: 'Fatalities', font: { size: 11 } }, overlaying: 'y', side: 'right', showgrid: false },
          legend: { orientation: 'h', x: 0, y: 1.15 }
        }
      };
    }
    const vehM = ys.map(r => (r.vehicles_registered_31_dec || 0) / 1e6);
    return {
      data: [
        {
          x: yearsClean, y: vehM, type: 'bar', name: 'Registered vehicles (millions)',
          marker: { color: PAL.stoneSoft },
          hovertemplate: '<b>%{x}</b><br>Registered fleet: %{y:.2f}M<extra></extra>'
        },
        {
          x: yearsClean, y: ys.map(r => r.fatalities_per_10000_vehicles), type: 'scatter', mode: 'lines+markers', name: 'Deaths / 10k vehicles (right axis)', yaxis: 'y2',
          line: { color: PAL.navy, width: 2.6 },
          marker: { size: 6.5, color: PAL.navy },
          hovertemplate: '<b>%{x}</b><br>Rate: %{y:.2f} deaths / 10k vehicles<extra></extra>'
        }
      ],
      layout: {
        margin: { l: 58, r: 66, t: 36, b: 54 },
        xaxis: { type: 'category', tickmode: 'array', tickvals: yearsClean, ticktext: yearsClean, tickangle: -30, showgrid: false },
        yaxis: { title: { text: 'Vehicles (millions)', font: { size: 11 } } },
        yaxis2: { title: { text: 'Deaths / 10k veh.', font: { size: 11 } }, overlaying: 'y', side: 'right', showgrid: false, rangemode: 'tozero' },
        legend: { orientation: 'h', x: 0, y: 1.15 }
      }
    };
  });

  const renderToggle = () => {
    toggleGroup.replaceChildren(
      el('button', { type: 'button', class: 'text-toggle' + (trendMode === 'counts' ? ' active' : ''), text: 'Counts', onclick: () => { trendMode = 'counts'; renderToggle(); trendFig.redraw(); } }),
      el('button', { type: 'button', class: 'text-toggle' + (trendMode === 'rate' ? ' active' : ''), text: 'Per 10k Vehicles', onclick: () => { trendMode = 'rate'; renderToggle(); trendFig.redraw(); } })
    );
  };
  renderToggle();

  const trendBand = el('section', { class: 'band' },
    el('div', { class: 'wrap ov-chart-grid' },
      trendFig.node,
      el('aside', { class: 'ov-notes' },
        el('p', { class: 'eyebrow', text: 'Reading the Record' }),
        el('div', { class: 'ov-note-item' },
          el('div', { class: 'ov-note-num', text: '01 · EXPOSURE VS. VOLUME' }),
          el('h3', { class: 'ov-note-title', text: 'Absolute deaths rose while fleet-adjusted rates halved' }),
          el('p', { class: 'ov-note-text', text: `Between 2012 and 2024, registered vehicles grew from 16.6M to 37.1M. Deaths per 10,000 vehicles fell from 9.73 to 4.97 — yet total annual lives lost climbed from 16,175 to 18,449.` })
        ),
        el('div', { class: 'ov-note-item' },
          el('div', { class: 'ov-note-num', text: '02 · PROVISIONAL 2025 SIGNAL' }),
          el('h3', { class: 'ov-note-title', text: 'First-half deaths dipped in provisional reporting' }),
          el('p', { class: 'ov-note-text', text: `Jan–Jun 2025 recorded ${fInt(j['2025'])} deaths (${fPct(h1Chg)} vs H1 2024, ${fPct(h1Chg23)} vs H1 2023). Both figures remain provisional and subject to police reconciliation.` })
        ),
        el('div', { class: 'ov-note-item' },
          el('div', { class: 'ov-note-num', text: '03 · DECISION SCOPE' }),
          el('h3', { class: 'ov-note-title', text: 'Priority rank ≠ crash probability forecast' }),
          el('p', { class: 'ov-note-text', text: 'No ML model is claimed on 74 district-year rows. The engine ranks where official evidence justifies closer engineering review first.' })
        )
      )
    )
  );

  // Band 4: Full-Width Linen Band — Top 10 Priority Districts (Dumbbell / Lollipop)
  const topFig = figureBlock({
    kicker: 'Fig. 02 · Risk Engine v' + o.engine.version + ' Output',
    title: 'Top 10 Priority Districts (Score 0–100)',
    sub: 'Relative percentile index across burden (30%), severity (30%), hazard locations (20%), trend (15%), and hospital access (5%). Click any district to inspect.',
    source: 'RoadRisk AI engine (derived from 2021–2025 inputs)',
    note: 'Hover to see rank sensitivity range across 7 alternative weightings.',
    height: 360
  }, () => {
    const t = o.top_priority_districts.slice().reverse();
    return {
      data: [
        {
          type: 'bar', orientation: 'h', name: 'Priority score',
          x: t.map(r => r.priority_score),
          y: t.map(r => r.district),
          width: 0.24,
          marker: { color: t.map(r => r.priority_band === 'High' ? PAL.red : PAL.amber) },
          showlegend: false,
          hoverinfo: 'skip'
        },
        {
          type: 'scatter', mode: 'markers+text', name: 'Score',
          x: t.map(r => r.priority_score),
          y: t.map(r => r.district),
          text: t.map(r => `${f1(r.priority_score)}  (r ${r.rank_min}–${r.rank_max})`),
          textposition: 'middle right',
          textfont: { family: 'IBM Plex Mono, monospace', size: 10.5, color: PAL.ink },
          marker: { size: 11, color: t.map(r => r.priority_band === 'High' ? PAL.red : PAL.amber), line: { color: PAL.paper, width: 1.5 } },
          customdata: t.map(r => [r.priority_rank, r.rank_min, r.rank_max, r.district_id, r.mean_annual_deaths, r.rate_per_100]),
          hovertemplate: '<b>%{y}</b><br>Rank #%{customdata[0]} (range %{customdata[1]}–%{customdata[2]})<br>Score: %{x:.1f}<br>Mean deaths/yr: %{customdata[4]:.0f}<br>Deaths/100 crashes: %{customdata[5]:.1f}<extra></extra>',
          showlegend: false
        }
      ],
      layout: {
        margin: { l: 132, r: 102, t: 10, b: 44 },
        xaxis: { title: { text: 'Relative Priority Score (0–100)', font: { size: 11 } }, range: [0, 104], dtick: 20, showgrid: true },
        yaxis: { showgrid: false }
      },
      onClick: ev => {
        const pt = ev && ev.points && ev.points[0];
        if (pt && pt.customdata && pt.customdata[3]) {
          SELECTED = pt.customdata[3];
          location.hash = '#/districts';
        }
      }
    };
  });

  const priorityBand = el('section', { class: 'band band-linen' },
    el('div', { class: 'wrap ov-priority-split' },
      el('div', {},
        el('p', { class: 'eyebrow eyebrow-red', text: 'Relative Prioritisation' }),
        el('h2', { class: 'section-title', text: 'Twelve districts form the top tier — exact order shifts with policy weights' }),
        el('p', { class: 'prose', style: 'margin-top:12px', text: 'Sensitivity tests across seven alternative weightings preserve 8–10 of the top 10 districts (Spearman ρ 0.88–0.96). Treating the High band as a cohort avoids over-interpreting single-rank differences.' }),
        el('div', { style: 'margin-top:18px;display:flex;gap:18px;flex-wrap:wrap;align-items:center' },
          el('a', { class: 'link-arrow', href: '#/districts', text: 'Compare all 37 districts →' }),
          el('a', { class: 'link-arrow', href: '#/sources#sensitivity', text: 'View sensitivity suite' })
        )
      ),
      topFig.node
    )
  );

  // Band 5: Compact Intervention Engine Summary (NOT duplicating flowchart)
  const totalIv = iv.items.length || 1;
  const engineBand = el('section', { class: 'band' },
    el('div', { class: 'wrap ov-engine-band' },
      el('div', {},
        el('p', { class: 'eyebrow eyebrow-teal', text: 'Explainable Decision Engine' }),
        el('h2', { class: 'section-title', text: 'Every recommendation declares its evidence strength' }),
        el('p', { class: 'prose', style: 'margin-top:8px', text: `Across Tamil Nadu’s 37 districts, ${iv.items.length} rule-based action entries are graded as Documented, Indicated, or Hypothesis — plus ${iv.statewide_programmes.length} statewide heavy-vehicle programmes.` })
      ),
      el('div', {},
        el('div', { class: 'prop-bar', role: 'img', 'aria-label': 'Distribution of intervention evidence levels' },
          el('button', { type: 'button', class: 'prop-seg doc', style: `width:${(evCounts.Documented / totalIv * 100).toFixed(1)}%`, title: `Documented: ${evCounts.Documented}`, onclick: () => { location.hash = '#/interventions'; } }),
          el('button', { type: 'button', class: 'prop-seg ind', style: `width:${(evCounts.Indicated / totalIv * 100).toFixed(1)}%`, title: `Indicated: ${evCounts.Indicated}`, onclick: () => { location.hash = '#/interventions'; } }),
          el('button', { type: 'button', class: 'prop-seg hyp', style: `width:${(evCounts.Hypothesis / totalIv * 100).toFixed(1)}%`, title: `Hypothesis: ${evCounts.Hypothesis}`, onclick: () => { location.hash = '#/interventions'; } }),
          naCount > 0 && el('button', { type: 'button', class: 'prop-seg na', style: `width:${(naCount / totalIv * 100).toFixed(1)}%`, title: `No rule triggered: ${naCount}`, onclick: () => { location.hash = '#/interventions'; } })
        ),
        el('div', { class: 'prop-legend' },
          el('span', {}, el('i', { class: 'swatch', style: 'background:var(--teal);margin-right:6px' }), `Documented: ${evCounts.Documented}`),
          el('span', {}, el('i', { class: 'swatch', style: 'background:var(--navy);margin-right:6px' }), `Indicated: ${evCounts.Indicated}`),
          el('span', {}, el('i', { class: 'swatch', style: 'background:var(--amber);margin-right:6px' }), `Hypothesis: ${evCounts.Hypothesis}`),
          naCount > 0 && el('span', {}, el('i', { class: 'swatch', style: 'background:#C2BAA8;margin-right:6px' }), `No rule triggered: ${naCount}`)
        ),
        el('div', { style: 'margin-top:14px' },
          el('a', { class: 'link-arrow', href: '#/interventions', text: 'Inspect full decision console →' })
        )
      )
    )
  );

  return el('div', {}, heroBand, pulseBand, trendBand, priorityBand, engineBand);
}

// =========================================================
// PAGE B: DISTRICT ANALYSIS — Geographic Intelligence
// =========================================================
async function pageDistricts() {
  const [dl, gj, layers] = await Promise.all([
    api('/api/districts?limit=500'),
    api('/api/map/districts'),
    api('/api/map/layers')
  ]);
  const list = dl.items;

  let bandFilter = '';
  let searchQ = '';
  let currentMetric = 'priority_score';
  let activeId = SELECTED || (list[0] && list[0].district_id);

  const mapDiv = el('div', { class: 'map-canvas', id: 'dist-map' });
  const dossier = el('div', { class: 'dist-dossier' });
  const quickSelect = selectCtrl(
    list.map(r => ({ v: r.district_id, t: `#${r.priority_rank} · ${r.district} (${f1(r.priority_score)})` })),
    activeId,
    v => selectDistrict(v),
    'Jump to district'
  );
  const tableHolder = el('div');

  // Map controller
  let map = null, poly = null, legend = null;
  const extraLayers = {};

  function drawChoropleth() {
    if (!map) return;
    if (poly) map.removeLayer(poly);
    if (legend) map.removeControl(legend);
    const vals = gj.features.map(f => f.properties[currentMetric]);
    const br = breaksFor(vals);
    const M = MAP_METRICS[currentMetric];
    poly = L.geoJSON(gj, {
      style: f => {
        const isSel = f.properties.district_id === activeId;
        return {
          color: isSel ? '#0E1B2A' : '#4A5766',
          weight: isSel ? 2.8 : 0.85,
          opacity: isSel ? 1 : 0.75,
          fillOpacity: isSel ? 0.88 : 0.74,
          fillColor: colorFor(f.properties[currentMetric], br, RAMP_RISK)
        };
      },
      onEachFeature: (f, layer) => {
        const p = f.properties;
        const tip = `${p.district}${p.priority_rank ? ' · Rank #' + p.priority_rank : ''} · ${p[currentMetric] == null ? 'n/a' : M.fmt(p[currentMetric])}`;
        layer.bindTooltip(tip, { sticky: true });
        layer.on('click', () => selectDistrict(p.district_id));
      }
    }).addTo(map);
    // Bring selected layer to front
    poly.eachLayer(l => {
      if (l.feature && l.feature.properties.district_id === activeId && l.bringToFront) l.bringToFront();
    });

    legend = L.control({ position: 'bottomright' });
    legend.onAdd = () => {
      const valid = vals.filter(x => x != null && !Number.isNaN(x));
      const lo = Math.min(...valid), hi = Math.max(...valid);
      const edges = [lo, ...br, hi];
      const box = el('div', { class: 'legend' },
        el('div', { class: 'legend-title', text: M.label }),
        el('div', { class: 'legend-sub', text: M.period })
      );
      RAMP_RISK.forEach((c, i) => box.append(el('div', {}, el('i', { style: 'background:' + c }), `${M.fmt(edges[i])} – ${M.fmt(edges[i + 1])}`)));
      return box;
    };
    legend.addTo(map);
  }

  async function selectDistrict(id) {
    activeId = id;
    SELECTED = id;
    quickSelect.value = id;
    drawChoropleth();
    tableCtrl.refresh();
    dossier.replaceChildren(el('div', { class: 'loading-state', style: 'padding:32px 0', text: 'Loading district dossier…' }));
    try {
      const d = await api('/api/districts/' + id);
      dossier.replaceChildren(...buildDossier(d));
    } catch (e) {
      dossier.replaceChildren(editorialAlert('Error', e.message, 'red'));
    }
  }

  function buildDossier(d) {
    const s = d.summary, ev = d.evidence, dp = d.dimension_percentiles || {};
    const out = [];

    // Header + explanation
    out.push(el('div', { class: 'dossier-head' },
      el('p', { class: 'eyebrow', text: `Rank #${s.priority_rank} of 37 · Weight-test range ${s.rank_min}–${s.rank_max}` }),
      el('h2', { class: 'dossier-name', text: s.district }),
      el('div', { class: 'dossier-meta-line' },
        stampBand(s.priority_band),
        stampConf(s.confidence_level),
        el('span', { class: 'mono text-muted', style: 'font-size:11px', text: ev.severity_vs_state || '' })
      ),
      el('p', { class: 'dossier-expl', text: d.explanation })
    ));

    // Inline hairline metrics (NO 6 mini-boxes!)
    out.push(el('div', { class: 'inline-stat-row' },
      el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'Score' }), el('span', { class: 'v', text: f1(s.priority_score) })),
      el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'Deaths/100 (CI)' }), el('span', { class: 'v', text: `${f1(ev.deaths_per_100_accidents_pooled)}${ev.rate_95_interval ? ` (${f1(ev.rate_95_interval[0])}–${f1(ev.rate_95_interval[1])})` : ''}` })),
      el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'H1 2025 Prov.' }), el('span', { class: 'v', text: fInt(d.series.jan_jun.deaths_jan_jun_2025) })),
      el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'No-Helmet Share' }), el('span', { class: 'v', text: d.helmet.share_of_deaths_pct != null ? f1(d.helmet.share_of_deaths_pct) + '%' : '–' })),
      el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: '2023 Hotspots' }), el('span', { class: 'v', text: d.hotspots.hotspots_total != null ? `${fInt(d.hotspots.hotspots_total)} (${fInt(d.hotspots.hotspots_funded_by_RSF)} funded)` : '–' })),
      el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'Road >10km Hosp.' }), el('span', { class: 'v', text: s.access_gap_pct != null ? f1(s.access_gap_pct) + '%' : '–' }))
    ));

    // NEW: 5-Dimension Risk Percentile Breakdown
    const dimsMeta = [
      ['fatality_burden', 'Fatality Burden', '30%'],
      ['severity_rate', 'Crash Severity', '30%'],
      ['hazard_locations', 'Hazard Locations', '20%'],
      ['trend', 'Recent Trend', '15%'],
      ['emergency_access_gap', 'Hospital Gap', '5%']
    ];
    out.push(el('div', {},
      el('p', { class: 'eyebrow', text: 'Why This Priority? · 5-Dimension Percentiles (0–100)' }),
      el('div', { class: 'dim-bars' }, dimsMeta.map(([k, lbl, wt]) => {
        const val = dp[k];
        const pct = val == null ? 0 : Math.max(0, Math.min(100, Number(val)));
        return el('div', { class: 'dim-row' },
          el('div', { class: 'dim-label' }, el('span', { text: lbl }), el('span', { class: 'wt', text: wt })),
          el('div', { class: 'dim-track' }, el('div', { class: 'dim-fill' + (pct >= 75 ? ' hi' : ''), style: `width:${pct}%` })),
          el('div', { class: 'dim-val', text: val == null ? 'n/a' : f1(val) })
        );
      }))
    ));

    // Paired Annual + H1 Trend Mini-Plot
    const pDiv = el('div', { class: 'plot', style: 'height:190px' });
    out.push(el('figure', { class: 'figure figure-subtle', style: 'margin:0' },
      el('div', { class: 'figure-head' },
        el('div', {}, el('p', { class: 'figure-kicker', text: 'Trajectory' }), el('h3', { class: 'figure-title', style: 'font-size:16px', text: 'Annual Deaths (2021–23) & First-Half Trend (H1 23–25)' }))
      ),
      el('div', { class: 'plot-shell' }, pDiv)
    ));
    const h1 = d.series.jan_jun || {};
    renderPlot(pDiv, () => ({
      data: [
        { type: 'bar', name: 'Full year', x: d.series.years.map(String), y: d.series.deaths, marker: { color: PAL.navy }, text: d.series.deaths.map(fInt), textposition: 'outside', cliponaxis: false, hovertemplate: '%{x} full year: %{y:,.0f}<extra></extra>' },
        { type: 'bar', name: 'Jan–Jun (prov. 25)', x: ['H1 23', 'H1 24', 'H1 25p'], y: [h1.deaths_jan_jun_2023, h1.deaths_jan_jun_2024, h1.deaths_jan_jun_2025], marker: { color: PAL.redSoft }, text: [h1.deaths_jan_jun_2023, h1.deaths_jan_jun_2024, h1.deaths_jan_jun_2025].map(fInt), textposition: 'outside', cliponaxis: false, hovertemplate: '%{x}: %{y:,.0f}<extra></extra>' }
      ],
      layout: {
        margin: { l: 42, r: 10, t: 24, b: 34 },
        xaxis: { type: 'category', showgrid: false },
        yaxis: { title: 'Deaths', range: [0, Math.max(...d.series.deaths, h1.deaths_jan_jun_2023 || 0, h1.deaths_jan_jun_2024 || 0, h1.deaths_jan_jun_2025 || 0, 1) * 1.24] },
        legend: { orientation: 'h', x: 0, y: 1.18, font: { size: 10.5 } }
      }
    }), { height: 190 });

    // Recommended Actions
    out.push(el('div', {},
      el('p', { class: 'eyebrow eyebrow-teal', text: `Recommended Actions (${d.recommendations.length})` }),
      el('div', { class: 'acc-list' }, d.recommendations.map(r => el('details', { class: 'acc-row', open: d.recommendations.length <= 2 ? true : null },
        el('summary', {}, el('span', { text: r.intervention }), stampEv(r.evidence_level)),
        el('div', { class: 'acc-body' },
          el('p', { text: r.evidence }),
          el('p', { class: 'acc-meta', text: 'Caveat: ' + r.caveat }),
          el('p', { class: 'acc-meta', text: 'Source: ' + r.source + ' · Confidence: ' + r.confidence })
        )
      )))
    ));

    // Legacy black spots (if any)
    if (d.blackspots && d.blackspots.length) {
      out.push(el('details', { class: 'acc-row', style: 'border-top:1px solid var(--rule)' },
        el('summary', {},
          el('span', { text: `Legacy NH Black Spots (${d.blackspots.length}, 2011–13 historical)` }),
          el('span', { class: 'stamp stamp-neutral', text: 'Expand' })
        ),
        el('div', { class: 'acc-body' },
          ledgerTable([
            { key: 'black_spot_code', label: 'Code' },
            { key: 'location_text', label: 'Published Location' },
            { key: 'total_fatalities_2011_13', label: 'Deaths', num: true, fmt: fInt },
            { key: 'morth_priority_tier', label: 'Tier', num: true }
          ], d.blackspots.slice(0, 30), { sortKey: 'total_fatalities_2011_13', sortDir: -1 }).node
        )
      ));
    }

    // Confidence & Data notes
    const allNotes = [...(d.confidence_notes || []), ...(d.data_notes || [])];
    if (allNotes.length) {
      out.push(el('div', {},
        el('p', { class: 'eyebrow', text: 'Evidence & Uncertainty Notes' }),
        el('ul', { class: 'footnote-list' }, allNotes.map(n => el('li', { text: n })))
      ));
    }

    return out;
  }

  // Layer toggles for district map (real OSM layers!)
  const layerChips = el('div', { class: 'map-layer-chips' });
  for (const l of layers.filter(x => x.id !== 'districts')) {
    const lbl = el('label', { class: 'layer-toggle' + (l.available ? '' : ' disabled'), title: l.available ? l.attribution : 'Not built yet' });
    const cb = el('input', {
      type: 'checkbox',
      disabled: l.available ? null : true,
      onchange: async e => {
        lbl.classList.toggle('on', e.target.checked);
        if (!e.target.checked) { if (extraLayers[l.id]) map.removeLayer(extraLayers[l.id]); return; }
        if (!extraLayers[l.id]) {
          const data = await api(l.url);
          extraLayers[l.id] = L.geoJSON(data, l.type === 'line'
            ? { style: { color: '#1D3557', weight: 1.25, opacity: 0.72 }, renderer: L.canvas() }
            : { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 2.8, weight: 0.4, color: l.id === 'hospitals' ? '#B1261E' : '#13605B', fillOpacity: 0.75, renderer: L.canvas() }) });
        }
        extraLayers[l.id].addTo(map);
      }
    });
    const shortName = l.id === 'major_roads' ? 'Major roads' : l.id === 'rest_areas' ? 'Rest areas' : l.id === 'fuel' ? 'Fuel' : 'Hospitals';
    lbl.append(cb, el('span', { class: 'dot' }), el('span', { text: shortName }));
    layerChips.append(lbl);
  }

  const metricSelect = selectCtrl(
    Object.entries(MAP_METRICS).map(([k, m]) => ({ v: k, t: m.label })),
    currentMetric,
    v => { currentMetric = v; drawChoropleth(); },
    'Choropleth metric'
  );

  // Full-width bottom ledger (ALL 37 rows — NO internal scrollbar!)
  let tableCtrl = { refresh: () => {} };
  const renderTable = () => {
    const filtered = list.filter(r =>
      (!bandFilter || r.priority_band === bandFilter) &&
      (!searchQ || r.district.toLowerCase().includes(searchQ))
    );
    const cols = [
      { key: 'priority_rank', label: 'Rank', num: true },
      { key: 'district', label: 'District' },
      { key: 'priority_band', label: 'Band', render: r => stampBand(r.priority_band) },
      {
        key: 'priority_score', label: 'Score (0–100)', num: true,
        render: r => el('span', { class: 'spark-cell' },
          el('span', { class: 'spark-bar ' + (r.priority_band === 'High' ? 'hi' : r.priority_band === 'Medium' ? 'md' : '') }, el('i', { style: `width:${Math.min(100, r.priority_score)}%` })),
          el('span', { text: f1(r.priority_score) })
        )
      },
      { key: 'rank_min', label: 'Range', sortable: false, render: r => `${r.rank_min}–${r.rank_max}` },
      { key: 'mean_annual_deaths', label: 'Deaths/yr', num: true, defaultDesc: true, fmt: fInt },
      { key: 'rate_per_100', label: 'Deaths/100', num: true, defaultDesc: true, fmt: f1 },
      { key: 'trend_recent_pct', label: 'H1 Trend', num: true, defaultDesc: true, fmt: fPct },
      { key: 'confidence_level', label: 'Confidence', render: r => el('span', { class: 'mono', style: 'font-size:11.5px', text: r.confidence_level }) }
    ];
    tableCtrl = ledgerTable(cols, filtered, {
      sortKey: 'priority_rank',
      selectedKey: { k: 'district_id', v: () => activeId },
      onRow: r => {
        selectDistrict(r.district_id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    tableHolder.replaceChildren(tableCtrl.node);
  };

  const bandBar = el('div', { class: 'band-filter-bar' });
  const renderBandBar = () => {
    bandBar.replaceChildren(...['', 'High', 'Medium', 'Lower'].map(b => el('button', {
      type: 'button',
      class: 'filter-chip' + (bandFilter === b ? ' active' : ''),
      text: b || `All (${list.length})`,
      onclick: () => { bandFilter = b; renderBandBar(); renderTable(); }
    })));
  };
  renderBandBar();
  renderTable();

  later(() => {
    map = L.map(mapDiv, { scrollWheelZoom: false }).setView([10.82, 78.42], 7);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    onCleanup(() => { try { map.remove(); } catch (_) {} });
    drawChoropleth();
    setTimeout(() => map.invalidateSize(), 80);
    if (activeId) selectDistrict(activeId);
  });

  return el('div', {},
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap' },
        el('div', { class: 'dist-header' },
          el('div', {},
            el('p', { class: 'eyebrow', text: 'Spatial Intelligence · Survey of India Geometry · 37 Units' }),
            el('h1', { class: 'page-title-md', text: 'District Risk Atlas' })
          ),
          el('div', { class: 'filter-strip' },
            el('span', { class: 'mono text-muted', style: 'font-size:11px', text: 'JUMP TO:' }),
            quickSelect
          )
        ),
        el('div', { class: 'dist-workspace', style: 'margin-top:20px' },
          el('div', { class: 'dist-map-sticky' },
            el('div', { class: 'map-controls-top' },
              el('div', { style: 'display:flex;align-items:center;gap:10px' },
                el('span', { class: 'mono text-muted', style: 'font-size:10.5px', text: 'LAYER:' }),
                metricSelect
              ),
              layerChips
            ),
            el('div', { class: 'map-frame' }, mapDiv),
            el('p', { class: 'figure-caption', text: 'Click any polygon to update the analytical dossier. Nagapattinam & Mayiladuthurai share one pre-split boundary. OSM overlays reflect mapped features, not exhaustive inventories.' })
          ),
          dossier
        )
      )
    ),
    el('section', { class: 'band band-linen' },
      el('div', { class: 'wrap' },
        el('div', { style: 'display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:18px' },
          el('div', {},
            el('p', { class: 'eyebrow', text: 'Complete State Register' }),
            el('h2', { class: 'section-title', text: 'All 37 Ranked Map Units' })
          ),
          el('div', { class: 'filter-strip' },
            bandBar,
            el('input', { type: 'search', placeholder: 'Filter district…', oninput: e => { searchQ = e.target.value.trim().toLowerCase(); renderTable(); } })
          )
        ),
        tableHolder
      )
    )
  );
}

// =========================================================
// PAGE C: BLACK SPOTS — Highway Risk Intelligence
// =========================================================
async function pageBlackspots() {
  const [bs, dl, ov] = await Promise.all([api('/api/blackspots?limit=500'), api('/api/districts?limit=500'), api('/api/overview')]);
  const rows = bs.items;
  const totalDeaths = rows.reduce((a, r) => a + r.total_fatalities_2011_13, 0);
  const docCount = rows.filter(r => r.evidence_level.startsWith('Documented')).length;
  const persistentCount = rows.filter(r => r.persistent_multi_year).length;
  const unfunded23 = oSumHotspots(dl.items);

  function oSumHotspots(items) {
    const tot = items.reduce((a, r) => a + (r.hotspots_total || 0), 0);
    const fun = items.reduce((a, r) => a + (r.hotspots_funded || 0), 0);
    return { tot, fun, unfun: tot - fun };
  }

  const byD = {};
  rows.forEach(r => { byD[r.district_2013] = (byD[r.district_2013] || 0) + r.total_fatalities_2011_13; });
  const topLegacy = Object.entries(byD).sort((a, b) => b[1] - a[1]).slice(0, 12).reverse();
  const topHs = dl.items.filter(r => r.hotspots_total != null).sort((a, b) => b.hotspots_total - a.hotspots_total).slice(0, 12).reverse();

  const legacyFig = figureBlock({
    kicker: 'Fig. 01 · Historical Archive (2011–2013)',
    title: 'MoRTH NH Black-Spot Fatalities by Legacy District',
    sub: 'Top 12 pre-split 2013 districts summed across the 100 listed National Highway black spots.',
    source: 'MoRTH OM 08 Oct 2015, Annexure I',
    height: 360
  }, () => ({
    data: [{
      type: 'bar', orientation: 'h',
      x: topLegacy.map(t => t[1]), y: topLegacy.map(t => t[0]),
      text: topLegacy.map(t => fInt(t[1])), textposition: 'outside', cliponaxis: false,
      marker: { color: topLegacy.map((t, i) => i >= topLegacy.length - 3 ? PAL.red : PAL.navy) },
      hovertemplate: '<b>%{y}</b> (2013 district)<br>%{x:,.0f} fatalities (2011–13)<extra></extra>'
    }],
    layout: { margin: { l: 122, r: 44, t: 10, b: 40 }, xaxis: { title: 'Recorded fatalities (2011–13)' }, yaxis: { showgrid: false } }
  }));

  const hsFig = figureBlock({
    kicker: 'Fig. 02 · Recent Field Surveys (2023)',
    title: 'RSF Funding Coverage Across Top 12 Hotspot Districts',
    sub: '2023 district field-survey hotspots split by Road Safety Fund (RSF) allocation status.',
    source: 'TN Road Accident Analysis June 2025, Table 6',
    note: 'Hotspot selection criteria are unstated; counts partly reflect local survey effort.',
    height: 360
  }, () => ({
    data: [
      { type: 'bar', orientation: 'h', name: 'Funded (RSF)', x: topHs.map(r => r.hotspots_funded), y: topHs.map(r => r.district), marker: { color: PAL.teal } },
      { type: 'bar', orientation: 'h', name: 'Unfunded', x: topHs.map(r => r.hotspots_total - r.hotspots_funded), y: topHs.map(r => r.district), marker: { color: PAL.redSoft } }
    ],
    layout: { barmode: 'stack', margin: { l: 126, r: 18, t: 28, b: 40 }, xaxis: { title: 'Hotspots identified (2023)' }, yaxis: { showgrid: false }, legend: { orientation: 'h', x: 0, y: 1.12 } }
  }));

  // Register state + interactive detail banner
  const state = { district: '', tier: '', ev: '', q: '' };
  const detailBanner = el('div');
  const tableHolder = el('div');

  const showSpot = r => {
    detailBanner.replaceChildren(
      el('div', { class: 'bs-detail-banner' },
        el('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px' },
          el('div', {},
            el('p', { class: 'eyebrow eyebrow-red', text: `${r.black_spot_code} · Legacy NH ${r.nh_no_legacy || '–'} · ${r.district_2013} (2013 district)` }),
            el('h3', { class: 'section-title', text: r.location_text })
          ),
          el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
            stampEv(r.evidence_level.startsWith('Documented') ? 'Documented' : 'Location only'),
            r.persistent_multi_year && el('span', { class: 'stamp stamp-high', text: `Persistent (${r.years_with_fatalities} yrs)` }),
            r.current_district_ambiguous && el('span', { class: 'stamp stamp-medium', text: 'Split district' })
          )
        ),
        el('div', { class: 'bs-detail-grid' },
          el('div', {},
            el('div', { class: 'brief-k', text: 'Documented Causes (2011 Police List)' }),
            el('p', { class: 'brief-text', text: r.documented_causes || 'Not recorded in the source document.' })
          ),
          el('div', {},
            el('div', { class: 'brief-k', text: 'Documented Treatments Suggested (2011)' }),
            el('p', { class: 'brief-text', text: r.documented_treatments || 'Not recorded in the source document.' })
          )
        ),
        el('p', { class: 'figure-caption', style: 'margin-top:12px', text: `Category basis: ${r.category_basis || r.suggested_categories || 'No keyword match'} · Status: ${r.status}` })
      )
    );
  };

  const applyFilter = () => {
    const f = rows.filter(r =>
      (!state.district || r.district_2013 === state.district) &&
      (!state.tier || String(r.morth_priority_tier) === state.tier) &&
      (!state.ev || r.evidence_level.startsWith(state.ev)) &&
      (!state.q || (r.location_text || '').toLowerCase().includes(state.q) || (r.black_spot_code || '').toLowerCase().includes(state.q))
    );
    tableHolder.replaceChildren(ledgerTable([
      { key: 'engine_rank', label: '#', num: true },
      { key: 'black_spot_code', label: 'Code', render: r => el('span', { class: 'mono', style: 'font-weight:600;color:var(--ink)', text: r.black_spot_code }) },
      { key: 'location_text', label: 'Published Location (Verbatim)' },
      { key: 'nh_no_legacy', label: 'Old NH' },
      { key: 'district_2013', label: '2013 District' },
      { key: 'total_fatalities_2011_13', label: 'Deaths', num: true, defaultDesc: true, fmt: fInt },
      { key: 'morth_priority_tier', label: 'Tier', num: true },
      { key: 'evidence_level', label: 'Record', render: r => stampEv(r.evidence_level.startsWith('Documented') ? 'Documented' : 'Location only') }
    ], f, {
      sortKey: 'engine_rank',
      pageSize: 20,
      onRow: showSpot
    }).node);
  };
  const dists = [...new Set(rows.map(r => r.district_2013))].sort();
  applyFilter();
  if (rows[0]) showSpot(rows[0]);

  return el('div', {},
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap' },
        el('p', { class: 'eyebrow eyebrow-amber', text: 'Highway Risk Intelligence · Historical & Survey Records' }),
        el('h1', { class: 'page-title-md', text: 'Black Spots & Field Hotspots' }),
        el('p', { class: 'lead', text: 'Three distinct official definitions of highway hazard — kept deliberately separate so legacy records are never confused with present-day crash corridors.' }),
        el('div', { style: 'margin-top:20px' },
          editorialAlert(
            'Why no map markers are shown here',
            'The 100 MoRTH NH black spots reflect 2011–2013 fatalities, use pre-split 2013 districts and legacy NH numbers, and contain zero latitude/longitude coordinates. RoadRisk AI intentionally refuses to geocode guesswork or fabricate markers. Verify every site against current e-DAR records before funding.',
            'amber'
          )
        ),
        el('div', { class: 'era-strip', style: 'margin-top:24px' },
          el('div', { class: 'era-col' },
            el('div', { class: 'era-year', text: '2011–2013 · Legacy Point Register' }),
            el('div', { class: 'era-num', text: fInt(rows.length) + ' spots' }),
            el('p', { class: 'era-desc', text: `${fInt(totalDeaths)} fatalities · ${docCount} matched to 2011 police causes/treatments · ${persistentCount} persistent across multiple years.` })
          ),
          el('div', { class: 'era-col' },
            el('div', { class: 'era-year', text: '2023 · District Field Surveys' }),
            el('div', { class: 'era-num', text: fInt(unfunded23.tot) + ' hotspots' }),
            el('p', { class: 'era-desc', text: `${fInt(unfunded23.fun)} funded under RSF (${f1(unfunded23.fun / unfunded23.tot * 100)}%) · ${fInt(unfunded23.unfun)} still unfunded.` })
          ),
          el('div', { class: 'era-col' },
            el('div', { class: 'era-year', text: '2023–2025 · e-DAR AI Identification' }),
            el('div', { class: 'era-num', text: fInt(ov.black_spots.nh_black_corridors_2023_25_tamil_nadu) + ' corridors' }),
            el('p', { class: 'era-desc', text: 'Continuous National Highway black corridors in Tamil Nadu (Lok Sabha Q.1878, 30 Jul 2026). Different unit from point spots.' })
          )
        )
      )
    ),
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap split-55-45' }, legacyFig.node, hsFig.node)
    ),
    el('section', { class: 'band band-linen' },
      el('div', { class: 'wrap' },
        el('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px;margin-bottom:18px' },
          el('div', {},
            el('p', { class: 'eyebrow', text: 'Source Archive · Click any row to inspect causes & treatments' }),
            el('h2', { class: 'section-title', text: 'NH Black-Spot Register (100 Records, Verbatim)' })
          ),
          el('div', { class: 'filter-strip' },
            selectCtrl([{ v: '', t: 'All 2013 districts' }, ...dists.map(d => ({ v: d, t: d }))], '', v => { state.district = v; applyFilter(); }, 'Filter 2013 district'),
            selectCtrl([{ v: '', t: 'All tiers' }, ...[1, 2, 3, 4, 5].map(t => ({ v: String(t), t: 'Tier ' + t }))], '', v => { state.tier = v; applyFilter(); }, 'Filter tier'),
            selectCtrl([{ v: '', t: 'All records' }, { v: 'Documented', t: 'Documented causes' }, { v: 'Location', t: 'Location only' }], '', v => { state.ev = v; applyFilter(); }, 'Filter evidence'),
            el('input', { type: 'search', placeholder: 'Search code or location…', oninput: e => { state.q = e.target.value.trim().toLowerCase(); applyFilter(); } })
          )
        ),
        detailBanner,
        tableHolder
      )
    ),
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap split-50' },
        el('div', {},
          el('p', { class: 'eyebrow', text: 'Evidence & Attribution Rules' }),
          el('h3', { class: 'section-title', text: 'How legacy spots feed current district scores' }),
          el('p', { class: 'prose', style: 'margin-top:8px', text: 'Where a 2013 district was later split (Kanchipuram, Villupuram, Vellore, Tirunelveli), fatalities are distributed pro rata to current deaths to preserve statewide totals. Those units carry an explicit split-district confidence penalty (-0.10).' })
        ),
        el('div', {},
          el('p', { class: 'eyebrow', text: 'Known Source Discrepancies' }),
          el('ul', { class: 'footnote-list' },
            el('li', { text: 'MoRTH OM 08 Oct 2015 summary mentions 103 spots, while Annexure I lists 100 contiguous codes (TN-001 to TN-100).' }),
            el('li', { text: 'Two additional 2014 spots (TN-101, TN-102) exist in the Jan 2016 addendum and appear inside district dossiers.' }),
            el('li', { text: 'Published spellings (e.g., “Omalr”, “Juction”) are preserved verbatim from source tables.' })
          )
        )
      )
    )
  );
}

// =========================================================
// PAGE D: HEAVY VEHICLES — Vulnerable Road User Storytelling
// =========================================================
async function pageHeavy() {
  const h = await api('/api/heavy-vehicles');
  const ind = h.impacting_vehicle_indicators_2025;
  const g = (geo, k) => ind.find(r => r.geography.startsWith(geo) && r.indicator === k) || {};
  const tk = 'deaths_where_truck_lorry_was_impacting_vehicle';
  const bk = 'deaths_where_bus_was_impacting_vehicle';
  const vk = 'share_of_truck_lorry_impact_deaths_that_were_pedestrians_cyclists_two_wheeler_riders';
  const bvk = 'share_of_bus_impact_deaths_that_were_pedestrians_cyclists_two_wheeler_riders';
  const tock = 'truck_lorry_occupants_killed';

  const tnTruckVru = g('Tamil Nadu', vk);
  const inTruckVru = g('India', vk);
  const tnBusVru = g('Tamil Nadu', bvk);
  const inBusVru = g('India', bvk);
  const tnTruck = g('Tamil Nadu', tk);
  const inTruck = g('India', tk);
  const tnBus = g('Tamil Nadu', bk);
  const inBus = g('India', bk);
  const tnOcc = g('Tamil Nadu', tock);

  // Dark Editorial Hero Band (distinct identity across app!)
  const heroInk = el('section', { class: 'band band-ink' },
    el('div', { class: 'wrap hv-hero-grid' },
      el('div', {},
        el('p', { class: 'eyebrow eyebrow-red', text: 'Heavy-Vehicle & Vulnerable Road User Safety · MoRTH 2025' }),
        el('h1', { class: 'display-title' },
          'When a truck hits someone in Tamil Nadu, ',
          el('em', { style: 'color:#EF8078', text: f1(tnTruckVru.share_of_all_deaths_pct) + '%' }),
          ' of the time they are outside a vehicle.'
        ),
        el('p', { class: 'lead', text: `Two-wheeler riders, pedestrians, and cyclists bear ${fInt(tnTruckVru.value)} of ${fInt(tnTruck.value)} deaths where a truck or lorry was the impacting vehicle — 21 percentage points higher than the Indian average.` }),
        el('div', { class: 'hv-contrast-note' },
          el('span', {}, 'Truck-impact deaths: ', el('strong', { text: `${fInt(tnTruck.value)} (${f1(tnTruck.share_of_all_deaths_pct)}% vs India ${f1(inTruck.share_of_all_deaths_pct)}%)` })),
          el('span', {}, 'Truck occupants killed: ', el('strong', { text: `${fInt(tnOcc.value)} (${f1(tnOcc.share_of_all_deaths_pct)}% of state deaths)` }))
        )
      ),
      el('div', { class: 'hv-compare-stack' },
        el('div', { class: 'hv-cmp-row' },
          el('div', { class: 'hv-cmp-head' },
            el('span', { class: 'hv-cmp-title', text: 'VRU share in truck / lorry impact deaths' }),
            el('span', { class: 'hv-cmp-big', text: `+${f1(tnTruckVru.share_of_all_deaths_pct - inTruckVru.share_of_all_deaths_pct)} pp` })
          ),
          el('div', { class: 'hv-bar-pair' },
            el('div', { class: 'hv-bar-line' }, el('span', { text: 'Tamil Nadu' }), el('div', { class: 'hv-track' }, el('div', { class: 'hv-fill-tn', style: `width:${tnTruckVru.share_of_all_deaths_pct}%` })), el('span', { text: f1(tnTruckVru.share_of_all_deaths_pct) + '%' })),
            el('div', { class: 'hv-bar-line' }, el('span', { text: 'India avg.' }), el('div', { class: 'hv-track' }, el('div', { class: 'hv-fill-in', style: `width:${inTruckVru.share_of_all_deaths_pct}%` })), el('span', { text: f1(inTruckVru.share_of_all_deaths_pct) + '%' }))
          )
        ),
        el('div', { class: 'hv-cmp-row' },
          el('div', { class: 'hv-cmp-head' },
            el('span', { class: 'hv-cmp-title', text: 'VRU share in bus impact deaths' }),
            el('span', { class: 'hv-cmp-big', text: `+${f1(tnBusVru.share_of_all_deaths_pct - inBusVru.share_of_all_deaths_pct)} pp` })
          ),
          el('div', { class: 'hv-bar-pair' },
            el('div', { class: 'hv-bar-line' }, el('span', { text: 'Tamil Nadu' }), el('div', { class: 'hv-track' }, el('div', { class: 'hv-fill-tn', style: `width:${tnBusVru.share_of_all_deaths_pct}%` })), el('span', { text: f1(tnBusVru.share_of_all_deaths_pct) + '%' })),
            el('div', { class: 'hv-bar-line' }, el('span', { text: 'India avg.' }), el('div', { class: 'hv-track' }, el('div', { class: 'hv-fill-in', style: `width:${inBusVru.share_of_all_deaths_pct}%` })), el('span', { text: f1(inBusVru.share_of_all_deaths_pct) + '%' }))
          )
        ),
        el('p', { class: 'figure-caption', style: 'color:#8FA0B2;margin:0', text: `Bus impact deaths: ${fInt(tnBus.value)} (${f1(tnBus.share_of_all_deaths_pct)}% vs India ${f1(inBus.share_of_all_deaths_pct)}%). Source: MoRTH Road Accidents in India 2025, Annexure 29(a)–(i).` })
      )
    )
  );

  // Chapter I: Victim breakdown
  const VRU_SET = new Set(['Pedestrians', 'Bicycle riders', 'Two-wheeler riders/pillions']);
  const victims = h.truck_impact_deaths_by_victim_2025.slice().sort((a, b) => a.deaths - b.deaths);
  const victimFig = figureBlock({
    kicker: 'Chapter I · Victim Composition (2025)',
    title: 'Truck-Impact Deaths by Victim Group',
    sub: 'Red bars denote vulnerable road users (VRUs) outside enclosed vehicles.',
    source: 'MoRTH Road Accidents in India 2025, Annexure 29',
    height: 350
  }, () => ({
    data: [{
      type: 'bar', orientation: 'h',
      x: victims.map(r => r.deaths),
      y: victims.map(r => cleanVehLabel(r.victim_group)),
      text: victims.map(r => fInt(r.deaths)),
      textposition: 'outside', cliponaxis: false,
      marker: { color: victims.map(r => VRU_SET.has(r.victim_group) ? PAL.red : PAL.stone) },
      hovertemplate: '<b>%{y}</b><br>%{x:,.0f} deaths<extra></extra>'
    }],
    layout: { margin: { l: 170, r: 46, t: 10, b: 40 }, xaxis: { title: 'Deaths (truck/lorry impacting vehicle)' }, yaxis: { showgrid: false } }
  }));

  // Chapter II: Vehicle categories (horizontal so zero label truncation!)
  const vt = h.vehicle_type_2022_2023;
  const types23 = vt.filter(r => r.vehicle_type !== 'TOTAL' && r.year === 2023).slice().sort((a, b) => a.deaths - b.deaths);
  const at = (t, y, k) => (vt.find(r => r.vehicle_type === t && r.year === y) || {})[k];

  const vehDeathsFig = figureBlock({
    kicker: 'Chapter II · SCRB Crash Category (2022 vs 2023)',
    title: 'Annual Deaths by Vehicle Category',
    sub: 'Truck / lorry deaths jumped +19.9% from 2022 to 2023 (7,556 crashes in 2023).',
    source: 'TN Road Accident Analysis 2023, Table-12',
    height: 360
  }, () => ({
    data: [2022, 2023].map((y, i) => ({
      type: 'bar', orientation: 'h', name: String(y),
      y: types23.map(r => cleanVehLabel(r.vehicle_type)),
      x: types23.map(r => at(r.vehicle_type, y, 'deaths')),
      marker: { color: i ? PAL.red : PAL.stone },
      hovertemplate: '<b>%{y}</b> (' + y + '): %{x:,.0f} deaths<extra></extra>'
    })),
    layout: { barmode: 'group', margin: { l: 168, r: 22, t: 26, b: 42 }, xaxis: { title: 'Deaths' }, yaxis: { showgrid: false }, legend: { orientation: 'h', x: 0, y: 1.12 } }
  }));

  const r23 = vt.filter(r => r.year === 2023).slice().sort((a, b) => a.deaths_per_100_accidents - b.deaths_per_100_accidents);
  const lethalityFig = figureBlock({
    kicker: 'Chapter II · Crash Lethality (2023)',
    title: 'Deaths per 100 Accidents by Vehicle Category',
    sub: 'Government buses (41.2) and trucks/lorries (35.8) exceed the statewide average (27.3).',
    source: 'TN Road Accident Analysis 2023, Table-12',
    height: 360
  }, () => ({
    data: [
      {
        type: 'bar', orientation: 'h', width: 0.24,
        y: r23.map(r => cleanVehLabel(r.vehicle_type)),
        x: r23.map(r => r.deaths_per_100_accidents),
        marker: { color: r23.map(r => r.vehicle_type === 'TOTAL' ? PAL.navy : (r.deaths_per_100_accidents > 30 ? PAL.red : PAL.stone)) },
        showlegend: false, hoverinfo: 'skip'
      },
      {
        type: 'scatter', mode: 'markers+text',
        y: r23.map(r => cleanVehLabel(r.vehicle_type)),
        x: r23.map(r => r.deaths_per_100_accidents),
        text: r23.map(r => f1(r.deaths_per_100_accidents)),
        textposition: 'middle right',
        textfont: { family: 'IBM Plex Mono, monospace', size: 10.5, color: PAL.ink },
        marker: { size: 9, color: r23.map(r => r.vehicle_type === 'TOTAL' ? PAL.navy : (r.deaths_per_100_accidents > 30 ? PAL.red : PAL.slate)) },
        showlegend: false,
        hovertemplate: '<b>%{y}</b><br>%{x:.1f} deaths per 100 crashes<extra></extra>'
      }
    ],
    layout: { margin: { l: 168, r: 44, t: 26, b: 42 }, xaxis: { title: 'Deaths / 100 accidents', range: [0, 50] }, yaxis: { showgrid: false } }
  }));

  // Chapter III: Road Type + Licence Suspensions (WITH 2025 H1 VISIBLE!)
  const rt = h.road_type_jan_jun.filter(r => !/^total/i.test(r.road_type)).slice().reverse();
  const roadTypeFig = figureBlock({
    kicker: 'Chapter III · Corridor Exposure',
    title: 'Deaths by Road Type (H1 2024 vs H1 2025 prov.)',
    sub: 'State Highways and NHAI corridors together account for over 62% of Tamil Nadu fatalities.',
    source: 'TN Road Accident Analysis June 2025, Table 15',
    height: 340
  }, () => ({
    data: [
      { type: 'bar', orientation: 'h', name: 'Jan–Jun 2024', y: rt.map(r => cleanVehLabel(r.road_type)), x: rt.map(r => r.deaths_upto_jun_2024_p), marker: { color: PAL.stone } },
      { type: 'bar', orientation: 'h', name: 'Jan–Jun 2025 (prov.)', y: rt.map(r => cleanVehLabel(r.road_type)), x: rt.map(r => r.deaths_upto_jun_2025_p), marker: { color: PAL.red } }
    ],
    layout: { barmode: 'group', margin: { l: 148, r: 18, t: 28, b: 42 }, xaxis: { title: 'Six-month deaths' }, yaxis: { showgrid: false }, legend: { orientation: 'h', x: 0, y: 1.12 } }
  }));

  const lc = h.licence_suspensions;
  const lcYears = lc.map(r => String(r.year).includes('2025') ? '2025 (H1)' : String(r.year));
  const ks = [
    ['over_speed', 'Over-speed', PAL.navy],
    ['overload_goods_carriage', 'Overloading (goods)', PAL.red],
    ['carrying_persons_goods_carriage', 'Persons in goods veh.', PAL.redSoft],
    ['mobile_phone_use', 'Mobile use', '#7B8794'],
    ['drunken_driving', 'Drunken driving', PAL.amber],
    ['red_light_jumping', 'Red-light jumping', PAL.stone]
  ];
  const suspFig = figureBlock({
    kicker: 'Chapter III · Enforcement Activity (Not Outcomes)',
    title: 'Driving-Licence Suspensions by Violation (2017–2025 H1)',
    sub: 'Note: 2025 covers Jan–Jun only (48,358 total suspensions).',
    source: 'TN Road Accident Analysis June 2025, Table 17',
    height: 340
  }, () => ({
    data: ks.map(([k, n, col]) => ({
      type: 'bar', name: n,
      x: lcYears,
      y: lc.map(r => r[k]),
      marker: { color: col },
      hovertemplate: '<b>%{x}</b> · ' + n + ': %{y:,.0f}<extra></extra>'
    })),
    layout: {
      barmode: 'stack',
      margin: { l: 60, r: 16, t: 48, b: 48 },
      xaxis: { type: 'category', tickmode: 'array', tickvals: lcYears, ticktext: lcYears, showgrid: false },
      yaxis: { title: { text: 'Suspensions', font: { size: 11 } } },
      legend: { orientation: 'h', x: 0, y: 1.24, font: { size: 10.5 } }
    }
  }));

  return el('div', {},
    heroInk,
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap' },
        editorialAlert(
          'Evidence Scope — State Level Only',
          'No district-level heavy-vehicle crash counts exist in the supplied official datasets. RoadRisk AI never derives or invents district truck/bus statistics from statewide totals.',
          'navy'
        )
      )
    ),
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap split-55-45' },
        victimFig.node,
        el('div', { style: 'padding-top:16px' },
          el('p', { class: 'eyebrow', text: 'Methodological Distinction' }),
          el('h2', { class: 'section-title', text: 'Do not confuse “impacting vehicle” with “occupants killed”' }),
          el('div', { class: 'prose', style: 'margin-top:12px' },
            el('p', {}, 'Official MoRTH matrix tables separate two fundamentally different metrics: ', el('strong', { text: 'Impacting-vehicle deaths' }), ' count every victim killed when struck by a truck or bus — overwhelmingly two-wheelers (1,732), pedestrians (421), and cyclists (38).'),
            el('p', {}, el('strong', { text: 'Occupant deaths' }), ' count only people riding inside the truck (271) or bus (202). Treating the latter as total heavy-vehicle harm understates road danger by nearly tenfold.')
          ),
          el('div', { style: 'margin-top:18px;border-top:1px solid var(--rule);padding-top:14px' },
            el('p', { class: 'eyebrow', text: 'Definitions & Cautions' }),
            el('ul', { class: 'footnote-list' }, h.definitions.map(d => el('li', { text: d })))
          )
        )
      )
    ),
    el('section', { class: 'band band-rule-top' },
      el('div', { class: 'wrap split-50' }, vehDeathsFig.node, lethalityFig.node)
    ),
    el('section', { class: 'band band-linen' },
      el('div', { class: 'wrap split-50' }, roadTypeFig.node, suspFig.node)
    ),
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap', style: 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px' },
        el('div', {},
          el('p', { class: 'eyebrow eyebrow-teal', text: 'Policy Response' }),
          el('h3', { class: 'section-title', text: `${h.programmes.length} Statewide Heavy-Vehicle Programmes Documented` }),
          el('p', { class: 'prose', style: 'margin:4px 0 0', text: 'Because evidence is statewide rather than district-specific, these programmes are maintained separately inside the Interventions Console.' })
        ),
        el('a', { class: 'btn-ink', href: '#/interventions', text: 'View Statewide Programmes →' })
      )
    )
  );
}

// =========================================================
// PAGE E: INFRASTRUCTURE — Map-First Geospatial Intelligence
// =========================================================
async function pageInfra() {
  const [o, gj, layers] = await Promise.all([
    api('/api/infrastructure'),
    api('/api/map/districts'),
    api('/api/map/layers')
  ]);
  const rows = o.district_indicators;
  const byDist = Object.fromEntries(rows.map(r => [r.district, r]));
  const lc = o.osm_layer_counts || {};

  // Join infra metrics into GeoJSON copy for choropleth overlay
  const infraGj = {
    type: 'FeatureCollection',
    features: gj.features.map(f => ({
      ...f,
      properties: { ...f.properties, ...(byDist[f.properties.district] || {}) }
    }))
  };

  let viewTab = 'map';
  let overlayMetric = 'none';
  let selectedDist = rows[0] ? rows[0].district : null;
  let showAllGaps = false;

  const tabsWrap = el('div', { class: 'underline-tabs' });
  const stageArea = el('div');

  const renderMapView = () => {
    const mapDiv = el('div', { class: 'map-canvas map-canvas-infra', id: 'infra-map' });
    const inspector = el('div', { class: 'infra-inspector' });
    const floatPanel = el('div', { class: 'infra-float-panel' });

    const drawInspector = name => {
      const r = byDist[name];
      if (!r) { inspector.replaceChildren(el('p', { class: 'mono text-muted', text: 'Click a district on the map.' })); return; }
      inspector.replaceChildren(
        el('p', { class: 'infra-float-title', text: 'OSM District Inventory' }),
        el('h4', { text: name }),
        el('div', { class: 'infra-kv' },
          el('div', {}, el('div', { class: 'k', text: 'Major Roads' }), el('div', { class: 'v', text: fInt(r.major_road_km) + ' km' })),
          el('div', {}, el('div', { class: 'k', text: 'Density' }), el('div', { class: 'v', text: f1(r.major_road_km_per_100km2) + '/100km²' })),
          el('div', {}, el('div', { class: 'k', text: 'Hospitals' }), el('div', { class: 'v', text: `${fInt(r.hospitals_mapped)} (${fInt(r.hospitals_emergency_tagged)} em.)` })),
          el('div', {}, el('div', { class: 'k', text: '>10km Gap' }), el('div', { class: 'v ' + (r.pct_major_road_gt10km_from_hospital >= 10 ? 'text-red' : ''), text: f1(r.pct_major_road_gt10km_from_hospital) + '%' })),
          el('div', {}, el('div', { class: 'k', text: 'Clinics' }), el('div', { class: 'v', text: fInt(r.clinics_mapped) })),
          el('div', {}, el('div', { class: 'k', text: 'Fuel / Bridges' }), el('div', { class: 'v', text: `${fInt(r.fuel_stations_mapped)} / ${fInt(r.bridge_segments_mapped)}` })),
          el('div', {}, el('div', { class: 'k', text: 'Rest Areas' }), el('div', { class: 'v ' + (r.rest_areas_mapped === 0 ? 'text-red' : ''), text: fInt(r.rest_areas_mapped) })),
          el('div', {}, el('div', { class: 'k', text: 'HGV Parking' }), el('div', { class: 'v', text: fInt(r.parking_hgv_tagged) }))
        ),
        el('p', { class: 'figure-caption', style: 'margin-top:10px', text: 'Straight-line distance to any mapped hospital. OSM-derived — not an official inventory.' })
      );
    };
    drawInspector(selectedDist);

    const layerList = el('div', { class: 'infra-layer-list' });
    const extra = {};
    let map = null, poly = null, legend = null;

    const drawOverlay = () => {
      if (!map) return;
      if (poly) map.removeLayer(poly);
      if (legend) map.removeControl(legend);
      const isNone = overlayMetric === 'none';
      const vals = infraGj.features.map(f => f.properties[overlayMetric]);
      const br = isNone ? [] : breaksFor(vals);
      const ramp = overlayMetric === 'pct_major_road_gt10km_from_hospital' ? RAMP_RISK : RAMP_TEAL;
      const M = INFRA_METRICS[overlayMetric];
      poly = L.geoJSON(infraGj, {
        style: f => {
          const isSel = f.properties.district === selectedDist;
          return {
            color: isSel ? '#0E1B2A' : '#4A5766',
            weight: isSel ? 2.6 : 0.8,
            fillOpacity: isNone ? (isSel ? 0.14 : 0.03) : 0.72,
            fillColor: isNone ? '#1D3557' : colorFor(f.properties[overlayMetric], br, ramp)
          };
        },
        onEachFeature: (f, l) => {
          const name = f.properties.district;
          l.bindTooltip(isNone ? name : `${name}: ${M.fmt(f.properties[overlayMetric])}`, { sticky: true });
          l.on('click', () => { selectedDist = name; drawInspector(name); drawOverlay(); });
        }
      }).addTo(map);

      if (!isNone) {
        legend = L.control({ position: 'bottomleft' });
        legend.onAdd = () => {
          const valid = vals.filter(x => x != null && !Number.isNaN(x));
          const lo = Math.min(...valid), hi = Math.max(...valid);
          const edges = [lo, ...br, hi];
          const box = el('div', { class: 'legend' }, el('div', { class: 'legend-title', text: M.label }));
          ramp.forEach((c, i) => box.append(el('div', {}, el('i', { style: 'background:' + c }), `${M.fmt(edges[i])} – ${M.fmt(edges[i + 1])}`)));
          return box;
        };
        legend.addTo(map);
      }
    };

    const layerDefs = layers.filter(x => x.id !== 'districts');
    for (const l of layerDefs) {
      const cntKey = l.id === 'major_roads' ? 'roads' : l.id;
      const cnt = lc[cntKey] ? fInt(lc[cntKey].features_in_tamil_nadu) : '';
      const row = el('div', { class: 'infra-layer-item' },
        el('label', {},
          el('input', {
            type: 'checkbox',
            disabled: l.available ? null : true,
            onchange: async e => {
              if (!e.target.checked) { if (extra[l.id]) map.removeLayer(extra[l.id]); return; }
              if (!extra[l.id]) {
                const data = await api(l.url);
                extra[l.id] = L.geoJSON(data, l.type === 'line'
                  ? { style: { color: '#1D3557', weight: 1.4, opacity: 0.78 }, renderer: L.canvas() }
                  : { pointToLayer: (f, ll) => L.circleMarker(ll, {
                      radius: l.id === 'rest_areas' ? 5.5 : 3,
                      weight: l.id === 'rest_areas' ? 1.2 : 0.4,
                      color: l.id === 'hospitals' ? '#B1261E' : (l.id === 'rest_areas' ? '#0E1B2A' : '#A35507'),
                      fillColor: l.id === 'hospitals' ? '#B1261E' : (l.id === 'rest_areas' ? '#13605B' : '#A35507'),
                      fillOpacity: l.id === 'rest_areas' ? 0.92 : 0.72,
                      renderer: L.canvas()
                    }) });
              }
              extra[l.id].addTo(map);
            }
          }),
          el('span', { text: l.id === 'major_roads' ? 'Major roads' : l.id === 'rest_areas' ? 'Rest areas' : l.id === 'fuel' ? 'Fuel stations' : 'Hospitals (all)' })
        ),
        el('span', { class: 'cnt', text: l.id === 'major_roads' ? '25,579' : cnt })
      );
      layerList.append(row);
    }

    floatPanel.append(
      el('p', { class: 'infra-float-title', text: 'OSM Map Layers (Toggle Live)' }),
      layerList,
      el('div', { style: 'margin-top:12px;padding-top:10px;border-top:1px solid var(--rule)' },
        el('p', { class: 'infra-float-title', text: 'District Overlay' }),
        selectCtrl(
          Object.entries(INFRA_METRICS).map(([k, m]) => ({ v: k, t: m.label })),
          overlayMetric,
          v => { overlayMetric = v; drawOverlay(); },
          'Infrastructure district overlay'
        )
      )
    );

    // 8-layer OSM extraction summary strip
    const layerOrder = [
      ['roads', 'Roads', false],
      ['bridges', 'Bridges', false],
      ['hospitals', 'Hospitals', false],
      ['clinics', 'Clinics', false],
      ['fuel', 'Fuel Stations', false],
      ['junctions', 'Junctions', false],
      ['parking', 'Parking', false],
      ['rest_areas', 'Rest Areas', true]
    ];
    const strip = el('div', { class: 'osm-count-strip' },
      layerOrder.map(([k, lbl, sparse]) => el('div', { class: 'osm-count-item' + (sparse ? ' sparse' : '') },
        el('div', { class: 'k', text: lbl }),
        el('div', { class: 'v', text: lc[k] ? fInt(lc[k].features_in_tamil_nadu) : '–' })
      ))
    );

    // 3 clean focused charts
    const t12 = rows.slice().sort((a, b) => b.major_road_km_per_100km2 - a.major_road_km_per_100km2).slice(0, 12).reverse();
    const hh12 = rows.slice().sort((a, b) => b.hospitals_mapped - a.hospitals_mapped).slice(0, 12).reverse();

    const c1 = figureBlock({
      kicker: 'Fig. 01 · Corridor Density',
      title: 'Major-Road Density (Top 12 Districts)',
      sub: 'Motorway, trunk & primary road km per 100 km² of district area.',
      source: 'OpenStreetMap (2026-12-14)',
      height: 340
    }, () => ({
      data: [{ type: 'bar', orientation: 'h', x: t12.map(r => r.major_road_km_per_100km2), y: t12.map(r => r.district), text: t12.map(r => f1(r.major_road_km_per_100km2)), textposition: 'outside', cliponaxis: false, marker: { color: PAL.navy } }],
      layout: { margin: { l: 126, r: 44, t: 10, b: 40 }, xaxis: { title: 'km / 100 km²' }, yaxis: { showgrid: false } }
    }));

    const c2 = figureBlock({
      kicker: 'Fig. 02 · Trauma Tag Completeness',
      title: 'Mapped Hospitals vs Emergency-Tagged (Top 12)',
      sub: 'Only ~3% of mapped hospitals carry an emergency=yes tag in OpenStreetMap.',
      source: 'OpenStreetMap (2026-12-14)',
      height: 340
    }, () => ({
      data: [
        { type: 'bar', orientation: 'h', name: 'All mapped', x: hh12.map(r => r.hospitals_mapped), y: hh12.map(r => r.district), marker: { color: PAL.stone } },
        { type: 'bar', orientation: 'h', name: 'Emergency-tagged', x: hh12.map(r => r.hospitals_emergency_tagged), y: hh12.map(r => r.district), marker: { color: PAL.red } }
      ],
      layout: { barmode: 'overlay', margin: { l: 126, r: 22, t: 28, b: 40 }, xaxis: { title: 'Hospital features' }, yaxis: { showgrid: false }, legend: { orientation: 'h', x: 0, y: 1.12 } }
    }));

    const gapToggle = el('div', { class: 'text-toggle-group' });
    const gapFig = figureBlock({
      kicker: 'Fig. 03 · Straight-Line Access Gap',
      title: 'Major Roads >10 km from Any Mapped Hospital',
      sub: 'No major road in any district is >20 km from a mapped hospital. Showing Top 12 by default.',
      source: 'OpenStreetMap (2026-12-14)',
      height: 360,
      controls: gapToggle
    }, () => {
      const base = rows.filter(r => r.pct_major_road_gt10km_from_hospital > 0).sort((a, b) => b.pct_major_road_gt10km_from_hospital - a.pct_major_road_gt10km_from_hospital);
      const listG = (showAllGaps ? base : base.slice(0, 12)).slice().reverse();
      return {
        data: [{
          type: 'bar', orientation: 'h',
          x: listG.map(r => r.pct_major_road_gt10km_from_hospital),
          y: listG.map(r => r.district),
          text: listG.map(r => f1(r.pct_major_road_gt10km_from_hospital) + '%'),
          textposition: 'outside', cliponaxis: false,
          marker: { color: listG.map(r => r.pct_major_road_gt10km_from_hospital >= 10 ? PAL.red : PAL.amber) }
        }],
        layout: {
          margin: { l: 140, r: 48, t: 10, b: 40 },
          xaxis: { title: '% of major-road length', range: [0, 20] },
          yaxis: { showgrid: false, tickfont: { size: showAllGaps ? 9.5 : 11 } }
        }
      };
    });
    const renderGapToggle = () => {
      gapToggle.replaceChildren(
        el('button', { type: 'button', class: 'text-toggle' + (!showAllGaps ? ' active' : ''), text: 'Top 12', onclick: () => { showAllGaps = false; renderGapToggle(); gapFig.redraw(); } }),
        el('button', { type: 'button', class: 'text-toggle' + (showAllGaps ? ' active' : ''), text: 'All >0%', onclick: () => { showAllGaps = true; renderGapToggle(); gapFig.redraw(); } })
      );
    };
    renderGapToggle();

    stageArea.replaceChildren(
      el('div', { class: 'infra-stage' }, floatPanel, inspector, mapDiv),
      el('section', { class: 'band band-tight' },
        el('div', { class: 'wrap' },
          el('p', { class: 'eyebrow', text: 'Extracted OpenStreetMap Layers Inside Tamil Nadu (2026-12-14)' }),
          strip,
          el('p', { class: 'figure-caption', style: 'margin-top:8px', text: o.caveats.join(' · ') })
        )
      ),
      el('section', { class: 'band band-tight' },
        el('div', { class: 'wrap split-50' }, c1.node, c2.node)
      ),
      el('section', { class: 'band band-linen' },
        el('div', { class: 'wrap' }, gapFig.node)
      )
    );

    const jobs = PENDING.splice(0);
    jobs.forEach(fn => { try { fn(); } catch (_) {} });

    map = L.map(mapDiv, { scrollWheelZoom: false }).setView([10.82, 78.42], 7);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    onCleanup(() => { try { map.remove(); } catch (_) {} });
    drawOverlay();
    setTimeout(() => map.invalidateSize(), 80);
  };

  const renderLedgerView = () => {
    const cols = [
      { key: 'district', label: 'District' },
      { key: 'major_road_km', label: 'Road km', num: true, defaultDesc: true, fmt: fInt },
      { key: 'major_road_km_per_100km2', label: 'km/100km²', num: true, defaultDesc: true, fmt: f1 },
      { key: 'hospitals_mapped', label: 'Hospitals', num: true, defaultDesc: true, fmt: fInt },
      { key: 'hospitals_emergency_tagged', label: 'Emerg. Tag', num: true, defaultDesc: true, fmt: fInt },
      { key: 'clinics_mapped', label: 'Clinics', num: true, defaultDesc: true, fmt: fInt },
      { key: 'fuel_stations_mapped', label: 'Fuel', num: true, defaultDesc: true, fmt: fInt },
      { key: 'bridge_segments_mapped', label: 'Bridges', num: true, defaultDesc: true, fmt: fInt },
      { key: 'rest_areas_mapped', label: 'Rest Areas', num: true, defaultDesc: true, fmt: fInt },
      { key: 'parking_hgv_tagged', label: 'HGV Park', num: true, defaultDesc: true, fmt: fInt },
      { key: 'pct_major_road_gt10km_from_hospital', label: '>10km Gap %', num: true, defaultDesc: true, fmt: f1 }
    ];
    stageArea.replaceChildren(
      el('section', { class: 'band band-tight' },
        el('div', { class: 'wrap' },
          el('p', { class: 'eyebrow', text: 'OSM-Derived District Ledger · 37 Map Units' }),
          el('h2', { class: 'section-title', style: 'margin-bottom:14px', text: 'Mapped Infrastructure Counts by District' }),
          ledgerTable(cols, rows, { sortKey: 'major_road_km_per_100km2', sortDir: -1 }).node
        )
      )
    );
  };

  const renderTabs = () => {
    tabsWrap.replaceChildren(
      el('button', { type: 'button', class: 'u-tab' + (viewTab === 'map' ? ' active' : ''), text: 'Explore Map & Insights', onclick: () => { viewTab = 'map'; renderTabs(); renderMapView(); } }),
      el('button', { type: 'button', class: 'u-tab' + (viewTab === 'table' ? ' active' : ''), text: 'District Data Ledger', onclick: () => { viewTab = 'table'; renderTabs(); renderLedgerView(); } })
    );
  };
  renderTabs();
  later(renderMapView);

  return el('div', {},
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap', style: 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px' },
        el('div', {},
          el('p', { class: 'eyebrow eyebrow-teal', text: 'OpenStreetMap Extract 2026-12-14 · Crowd-Mapped Coverage' }),
          el('h1', { class: 'page-title-md', text: 'Infrastructure Atlas' })
        ),
        el('div', { style: 'display:flex;align-items:center;gap:16px;flex-wrap:wrap' },
          el('span', { class: 'stamp stamp-medium', text: 'OSM-Derived · Not Official Gov Inventory' }),
          tabsWrap
        )
      )
    ),
    stageArea
  );
}

// =========================================================
// PAGE F: INTERVENTIONS — Decision Support Console
// =========================================================
async function pageInterventions() {
  const o = await api('/api/interventions?limit=500');
  const rows = o.items;

  const st = { ev: '', cat: '', conf: '', q: '' };
  let tab = 'district';
  let selRow = rows[0] || null;
  let pageIdx = 0;
  const pageSize = 14;

  const counts = {
    Documented: rows.filter(r => r.evidence_level.startsWith('Documented')).length,
    Indicated: rows.filter(r => r.evidence_level.startsWith('Indicated')).length,
    Hypothesis: rows.filter(r => r.evidence_level.startsWith('Hypothesis')).length
  };
  const naCount = rows.length - (counts.Documented + counts.Indicated + counts.Hypothesis);
  const cats = [...new Set(rows.flatMap(r => r.categories.split('; ').filter(Boolean)))].sort();

  const barWrap = el('div');
  const tabsWrap = el('div', { class: 'underline-tabs' });
  const mainArea = el('div');

  const renderEvBar = () => {
    const total = rows.length || 1;
    const itemBtn = (key, label, count, cls, color) => el('button', {
      type: 'button',
      class: 'prop-legend-btn' + (st.ev === key ? ' active' : ''),
      onclick: () => { st.ev = st.ev === key ? '' : key; pageIdx = 0; renderEvBar(); if (tab === 'district') renderDistrictConsole(); }
    }, el('span', { class: 'swatch', style: 'background:' + color }), el('span', { text: `${label}: ${count}` }));

    barWrap.replaceChildren(
      el('div', { class: 'prop-bar', role: 'group', 'aria-label': 'Filter actions by evidence strength' },
        el('button', { type: 'button', class: 'prop-seg doc', style: `width:${(counts.Documented / total * 100).toFixed(1)}%`, title: 'Filter Documented', onclick: () => { st.ev = st.ev === 'Documented' ? '' : 'Documented'; pageIdx = 0; renderEvBar(); renderDistrictConsole(); } }),
        el('button', { type: 'button', class: 'prop-seg ind', style: `width:${(counts.Indicated / total * 100).toFixed(1)}%`, title: 'Filter Indicated', onclick: () => { st.ev = st.ev === 'Indicated' ? '' : 'Indicated'; pageIdx = 0; renderEvBar(); renderDistrictConsole(); } }),
        el('button', { type: 'button', class: 'prop-seg hyp', style: `width:${(counts.Hypothesis / total * 100).toFixed(1)}%`, title: 'Filter Hypothesis', onclick: () => { st.ev = st.ev === 'Hypothesis' ? '' : 'Hypothesis'; pageIdx = 0; renderEvBar(); renderDistrictConsole(); } }),
        naCount > 0 && el('button', { type: 'button', class: 'prop-seg na', style: `width:${(naCount / total * 100).toFixed(1)}%`, title: 'No rule triggered', onclick: () => { st.ev = st.ev === 'n/a' ? '' : 'n/a'; pageIdx = 0; renderEvBar(); renderDistrictConsole(); } })
      ),
      el('div', { class: 'prop-legend' },
        itemBtn('Documented', 'Documented', counts.Documented, 'doc', 'var(--teal)'),
        itemBtn('Indicated', 'Indicated', counts.Indicated, 'ind', 'var(--navy)'),
        itemBtn('Hypothesis', 'Hypothesis', counts.Hypothesis, 'hyp', 'var(--amber)'),
        naCount > 0 && itemBtn('n/a', 'No rule triggered', naCount, 'na', '#C2BAA8'),
        st.ev && el('button', { type: 'button', class: 'link-arrow', text: 'Clear filter', onclick: () => { st.ev = ''; pageIdx = 0; renderEvBar(); renderDistrictConsole(); } })
      )
    );
  };

  const renderBrief = (briefEl, r) => {
    if (!r) { briefEl.replaceChildren(el('p', { class: 'mono text-muted', text: 'Select a decision row to inspect its evidence chain.' })); return; }
    const distSlug = r.district.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const evKey = (r.evidence_level || '').split(' ')[0];
    const evDef = o.evidence_levels[evKey] || 'No triggering rule matched official district thresholds.';

    briefEl.replaceChildren(
      el('p', { class: 'eyebrow eyebrow-red', text: `Structured Decision Brief · Rank #${r.priority_rank}` }),
      el('div', { class: 'brief-chain-step' },
        el('div', { class: 'brief-k', text: '01 · Priority Context' }),
        el('p', { class: 'brief-text' }, el('strong', { text: r.district }), ` · Categories: ${r.categories || 'None'}`)
      ),
      el('div', { class: 'brief-chain-step' },
        el('div', { class: 'brief-k', text: '02 · Recommended Action' }),
        el('h3', { class: 'brief-title', text: r.intervention })
      ),
      el('div', { class: 'brief-chain-step' },
        el('div', { class: 'brief-k', text: '03 · Supporting Evidence' }),
        el('p', { class: 'brief-text', text: r.evidence })
      ),
      el('div', { class: 'brief-chain-step' },
        el('div', { class: 'brief-k', text: '04 · Evidence Strength & Confidence' }),
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 8px' }, stampEv(r.evidence_level), stampConf(r.confidence)),
        el('p', { class: 'brief-text', style: 'font-size:12.5px;color:var(--ink-3)', text: evDef }),
        el('p', { class: 'acc-meta', style: 'margin-top:6px', text: 'Source: ' + r.source })
      ),
      el('div', { class: 'brief-chain-step' },
        el('div', { class: 'brief-k', text: '05 · Verification Needed Before Acting' }),
        el('p', { class: 'brief-text', text: r.caveat })
      ),
      el('div', { style: 'margin-top:16px' },
        el('button', {
          type: 'button', class: 'btn-ink',
          text: `Inspect ${r.district} on Map →`,
          onclick: () => { SELECTED = distSlug; location.hash = '#/districts'; }
        })
      )
    );
  };

  const renderDistrictConsole = () => {
    const filtered = rows.filter(r =>
      (!st.ev || r.evidence_level.startsWith(st.ev)) &&
      (!st.cat || r.categories.includes(st.cat)) &&
      (!st.conf || r.confidence === st.conf) &&
      (!st.q || r.district.toLowerCase().includes(st.q) || r.intervention.toLowerCase().includes(st.q))
    );
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (pageIdx >= totalPages) pageIdx = totalPages - 1;
    const slice = filtered.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize);
    if (slice.length && (!selRow || !filtered.includes(selRow))) selRow = slice[0];

    const listEl = el('div', { class: 'decision-list' });
    const briefEl = el('aside', { class: 'decision-brief' });
    renderBrief(briefEl, slice.length ? selRow : null);

    const drawRows = () => {
      listEl.replaceChildren(...(slice.length ? slice.map(r => el('button', {
        type: 'button',
        class: 'decision-row' + (selRow === r ? ' sel' : ''),
        onclick: () => { selRow = r; drawRows(); renderBrief(briefEl, r); }
      },
        el('span', { class: 'd-rank', text: '#' + r.priority_rank }),
        el('span', {},
          el('span', { class: 'd-dist', text: r.district }),
          el('span', { class: 'd-action', text: r.intervention })
        ),
        el('span', { class: 'd-tags' },
          stampEv(r.evidence_level),
          el('span', { class: 'mono text-muted', style: 'font-size:10px', text: 'Conf: ' + r.confidence })
        )
      )) : [el('p', { class: 'mono text-muted', style: 'padding:24px 0', text: 'No matching interventions.' })]));
    };
    drawRows();

    const start = filtered.length ? pageIdx * pageSize + 1 : 0;
    const end = Math.min(filtered.length, (pageIdx + 1) * pageSize);

    mainArea.replaceChildren(
      el('div', { class: 'filter-strip', style: 'margin-bottom:18px;justify-content:space-between' },
        el('div', { class: 'filter-strip' },
          selectCtrl([{ v: '', t: 'All categories' }, ...cats.map(c => ({ v: c, t: c }))], st.cat, v => { st.cat = v; pageIdx = 0; renderDistrictConsole(); }, 'Category'),
          selectCtrl([{ v: '', t: 'All confidence' }, { v: 'High', t: 'High' }, { v: 'Medium', t: 'Medium' }, { v: 'Low', t: 'Low' }], st.conf, v => { st.conf = v; pageIdx = 0; renderDistrictConsole(); }, 'Confidence'),
          el('input', { type: 'search', placeholder: 'Search district or action…', value: st.q, oninput: e => { st.q = e.target.value.trim().toLowerCase(); pageIdx = 0; renderDistrictConsole(); } })
        ),
        el('span', { class: 'mono text-muted', style: 'font-size:11px', text: `${filtered.length} matching entries` })
      ),
      el('div', { class: 'decision-split' },
        el('div', {},
          listEl,
          el('div', { class: 'pager' },
            el('span', { text: `Showing ${start}–${end} of ${filtered.length}` }),
            el('div', { class: 'pager-controls' },
              el('button', { type: 'button', class: 'btn-flat', disabled: pageIdx <= 0, onclick: () => { pageIdx--; renderDistrictConsole(); }, text: '← Previous' }),
              el('span', { text: `${pageIdx + 1} / ${totalPages}` }),
              el('button', { type: 'button', class: 'btn-flat', disabled: pageIdx >= totalPages - 1, onclick: () => { pageIdx++; renderDistrictConsole(); }, text: 'Next →' })
            )
          )
        ),
        briefEl
      )
    );
  };

  const renderStatewide = () => {
    mainArea.replaceChildren(
      el('div', {},
        el('p', { class: 'prose', style: 'margin-bottom:18px', text: 'These four programmes address heavy-vehicle and vulnerable-road-user risks where official evidence is statewide rather than district-specific.' }),
        el('div', { class: 'prog-editorial-list' }, o.statewide_programmes.map((p, i) => el('div', { class: 'prog-row' },
          el('div', {},
            el('div', { style: 'display:flex;gap:8px;align-items:center' },
              el('span', { class: 'mono text-muted', style: 'font-size:11px', text: `0${i + 1}` }),
              stampEv(p.evidence_level)
            ),
            el('h3', { class: 'prog-title', text: p.programme })
          ),
          el('div', {},
            el('p', { class: 'brief-text', text: p.evidence }),
            el('p', { class: 'acc-meta', style: 'margin-top:8px', text: 'Scope: ' + p.scope + ' · Source: ' + p.source })
          )
        )))
      )
    );
  };

  const renderTabs = () => {
    tabsWrap.replaceChildren(
      el('button', { type: 'button', class: 'u-tab' + (tab === 'district' ? ' active' : ''), text: `District Decision Register (${rows.length})`, onclick: () => { tab = 'district'; renderTabs(); renderDistrictConsole(); } }),
      el('button', { type: 'button', class: 'u-tab' + (tab === 'state' ? ' active' : ''), text: `Statewide Programmes (${o.statewide_programmes.length})`, onclick: () => { tab = 'state'; renderTabs(); renderStatewide(); } })
    );
  };

  renderEvBar();
  renderTabs();
  renderDistrictConsole();

  return el('div', {},
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap' },
        el('p', { class: 'eyebrow eyebrow-teal', text: 'Decision Support · Explainable Prioritisation' }),
        el('h1', { class: 'page-title-md', text: 'From official evidence to prioritised action' }),
        el('div', { class: 'decision-ribbon', style: 'margin-top:18px' },
          el('span', { class: 'step' }, el('strong', { text: '01' }), 'Evidence'),
          el('span', { class: 'arr', text: '→' }),
          el('span', { class: 'step' }, el('strong', { text: '02' }), 'Risk Explanation'),
          el('span', { class: 'arr', text: '→' }),
          el('span', { class: 'step' }, el('strong', { text: '03' }), 'Priority Rank'),
          el('span', { class: 'arr', text: '→' }),
          el('span', { class: 'step' }, el('strong', { text: '04' }), 'Intervention'),
          el('span', { class: 'arr', text: '→' }),
          el('span', { class: 'step' }, el('strong', { text: '05' }), 'Strength Grade')
        ),
        el('div', { style: 'margin-top:20px' }, barWrap),
        el('div', { style: 'margin-top:20px' }, tabsWrap)
      )
    ),
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap' }, mainArea)
    )
  );
}

// =========================================================
// PAGE G: METHODOLOGY & SOURCES — Research Monograph
// =========================================================
function buildEditorialFlowSVG() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 920 156');
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Four-stage risk engine architecture');
  svg.style.display = 'block';
  svg.style.maxWidth = '100%';

  const stages = [
    { x: 0, tag: 'STAGE 01', title: 'Official Data Ingest', lines: ['MoRTH 2021–2025', 'TN Police / SCRB', 'Survey of India & OSM'] },
    { x: 238, tag: 'STAGE 02', title: 'Reconcile & Crosswalk', lines: ['Totals verified vs PDFs', '37 map-unit alignment', 'Legacy split-district flags'] },
    { x: 476, tag: 'STAGE 03', title: 'Weighted Risk Score', lines: ['5 transparent dimensions', '0–100 percentile index', '7 sensitivity weight tests'] },
    { x: 714, tag: 'STAGE 04', title: 'Evidence-Graded Actions', lines: ['Documented / Indicated', 'Hypothesis checks', 'Confidence & caveats'] }
  ];

  stages.forEach((s, i) => {
    const lineTop = document.createElementNS(ns, 'line');
    lineTop.setAttribute('x1', s.x); lineTop.setAttribute('y1', '12');
    lineTop.setAttribute('x2', s.x + 206); lineTop.setAttribute('y2', '12');
    lineTop.setAttribute('stroke', i === 2 ? '#B1261E' : '#0E1B2A');
    lineTop.setAttribute('stroke-width', i === 2 ? '3' : '2');
    svg.appendChild(lineTop);

    const txt = (str, x, y, size, weight, color, mono) => {
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', x); t.setAttribute('y', y);
      t.setAttribute('font-size', size); t.setAttribute('font-weight', weight);
      t.setAttribute('fill', color);
      t.setAttribute('font-family', mono ? 'IBM Plex Mono, monospace' : 'Newsreader, Georgia, serif');
      t.textContent = str;
      svg.appendChild(t);
    };
    txt(s.tag, s.x, 34, '10.5', '600', i === 2 ? '#B1261E' : '#5F6B78', true);
    txt(s.title, s.x, 58, '17', '500', '#0E1B2A', false);
    s.lines.forEach((ln, li) => {
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', s.x); t.setAttribute('y', 86 + li * 21);
      t.setAttribute('font-size', '12'); t.setAttribute('fill', '#2E3B4A');
      t.setAttribute('font-family', 'IBM Plex Sans, sans-serif');
      t.textContent = '— ' + ln;
      svg.appendChild(t);
    });

    if (i < stages.length - 1) {
      const arr = document.createElementNS(ns, 'text');
      arr.setAttribute('x', s.x + 216); arr.setAttribute('y', 58);
      arr.setAttribute('font-size', '16'); arr.setAttribute('fill', '#B1261E');
      arr.setAttribute('font-family', 'IBM Plex Mono, monospace');
      arr.textContent = '→';
      svg.appendChild(arr);
    }
  });
  return svg;
}

// Safe DOM-only Markdown renderer for docs/methodology.md
function renderSafeMarkdown(md) {
  const frag = document.createDocumentFragment();
  const lines = String(md || '').split(/\r?\n/);
  let i = 0;

  const appendInline = (parent, text) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    for (const pt of parts) {
      if (pt.startsWith('**') && pt.endsWith('**')) parent.append(el('strong', { text: pt.slice(2, -2) }));
      else if (pt.startsWith('`') && pt.endsWith('`')) parent.append(el('code', { class: 'mono', style: 'font-size:12px;background:var(--paper-deep);padding:1px 4px', text: pt.slice(1, -1) }));
      else parent.append(document.createTextNode(pt));
    }
  };

  while (i < lines.length) {
    const ln = lines[i];
    if (!ln.trim()) { i++; continue; }
    if (ln.startsWith('# ')) { i++; continue; } // Title already shown
    if (ln.startsWith('## ')) {
      frag.append(el('h2', { text: ln.slice(3).trim() })); i++; continue;
    }
    if (ln.startsWith('### ')) {
      frag.append(el('h3', { text: ln.slice(4).trim() })); i++; continue;
    }
    if (ln.trim().startsWith('|') && i + 1 < lines.length && lines[i + 1].includes('---')) {
      const parseRow = row => row.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const headers = parseRow(ln);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      frag.append(el('div', { class: 'ledger-wrap' },
        el('table', {},
          el('thead', {}, el('tr', {}, headers.map(h => el('th', { text: h })))),
          el('tbody', {}, bodyRows.map(r => el('tr', {}, r.map(c => { const td = el('td'); appendInline(td, c); return td; }))))
        )
      ));
      continue;
    }
    if (ln.trim().startsWith('- ')) {
      const ul = el('ul');
      while (i < lines.length && lines[i].trim().startsWith('- ')) {
        const li = el('li'); appendInline(li, lines[i].trim().slice(2)); ul.append(li); i++;
      }
      frag.append(ul); continue;
    }
    const p = el('p');
    appendInline(p, ln.trim());
    frag.append(p);
    i++;
  }
  return frag;
}

async function pageSources() {
  const [s, m, hl, ov] = await Promise.all([api('/api/sources'), api('/api/methodology'), api('/api/health'), api('/api/overview')]);

  const dims = Object.entries(m.dimensions).map(([k, v]) => ({ key: k, ...v }));
  const sens = Object.entries(ov.engine.sensitivity).map(([k, v]) => ({
    label: friendlyScenario(k),
    rho: v.spearman_vs_default,
    overlap: v.top10_overlap_with_default
  })).sort((a, b) => a.rho - b.rho);

  const sensFig = figureBlock({
    kicker: 'Fig. 01 · Weight Sensitivity Suite',
    title: 'Ranking Robustness Across Alternative Weightings',
    sub: 'Spearman rank correlation (ρ) against default weights and top-10 district overlap.',
    source: 'RoadRisk AI engine v' + m.version,
    height: 330
  }, () => ({
    data: [{
      type: 'bar', orientation: 'h',
      x: sens.map(r => r.rho),
      y: sens.map(r => r.label),
      text: sens.map(r => `ρ = ${r.rho.toFixed(2)}  (${r.overlap}/10 top-10)`),
      textposition: 'outside', cliponaxis: false,
      marker: { color: PAL.teal },
      hovertemplate: '<b>%{y}</b><br>Spearman ρ: %{x:.3f}<extra></extra>'
    }],
    layout: { margin: { l: 215, r: 120, t: 10, b: 42 }, xaxis: { title: 'Spearman correlation (ρ)', range: [0, 1.28] }, yaxis: { showgrid: false } }
  }));

  // Source Register filter
  let srcCat = '';
  const srcHolder = el('div');
  const srcChips = el('div', { class: 'band-filter-bar' });
  const cats = [
    ['', 'All (' + s.count + ')'],
    ['A. Verified', 'Verified Public'],
    ['B. Derived', 'Derived'],
    ['Excluded', 'Excluded'],
    ['C. Simulated', 'Simulated (None)']
  ];
  const renderSrc = () => {
    srcChips.replaceChildren(...cats.map(([v, t]) => el('button', {
      type: 'button',
      class: 'filter-chip' + (srcCat === v ? ' active' : ''),
      text: t,
      onclick: () => { srcCat = v; renderSrc(); }
    })));
    const items = s.items.filter(x => !srcCat || x.category.startsWith(srcCat));
    srcHolder.replaceChildren(ledgerTable([
      { key: 'id', label: 'ID', render: r => el('span', { class: 'mono', style: 'font-weight:600', text: r.id }) },
      { key: 'category', label: 'Class', render: r => el('span', { class: 'mono', style: 'font-size:11px', text: r.category.replace(/^[ABC]\.\s*/, '') }) },
      { key: 'title', label: 'Dataset & Caveats', render: r => el('div', {}, el('div', { style: 'color:var(--ink);font-weight:500', text: r.title }), r.caveats && r.caveats !== '-' && el('div', { style: 'font-size:11.5px;color:var(--muted);margin-top:2px', text: r.caveats })) },
      { key: 'publisher', label: 'Publisher' },
      { key: 'period', label: 'Period' }
    ], items, { sortKey: 'id' }).node);
  };
  renderSrc();

  const toc = el('nav', { class: 'toc', 'aria-label': 'Methodology contents' },
    el('p', { class: 'toc-title', text: 'On This Page' }),
    ...[['scoring', '01 · Scoring Engine'], ['sensitivity', '02 · Sensitivity Analysis'], ['evidence', '03 · Evidence & Confidence'], ['sources', '04 · Data Source Register'], ['limitations', '05 · Limitations & Gaps'], ['system', '06 · System & Full Spec']].map(([id, lbl]) =>
      el('a', { href: '#/sources', text: lbl, onclick: e => { e.preventDefault(); const t = document.getElementById('ms-' + id); if (t) t.scrollIntoView({ behavior: 'smooth' }); } })
    )
  );

  const bodyCol = el('div', {},
    // 01 Scoring
    el('section', { class: 'mono-section', id: 'ms-scoring' },
      el('p', { class: 'eyebrow', text: `01 · Risk Engine v${m.version}` }),
      el('h2', { class: 'section-title', text: 'Transparent Weighted Percentile Scoring' }),
      el('p', { class: 'prose', style: 'margin:10px 0 22px', text: m.purpose }),
      buildEditorialFlowSVG(),
      el('div', { style: 'margin-top:26px' },
        ledgerTable([
          { key: 'label', label: 'Dimension', render: r => el('strong', { style: 'color:var(--ink)', text: r.label }) },
          { key: 'weight', label: 'Weight', num: true, render: r => el('span', { class: 'mono', style: 'font-weight:600;color:var(--red)', text: (r.weight * 100).toFixed(0) + '%' }) },
          { key: 'formula', label: 'Measure & Policy Rationale', render: r => el('div', {}, el('div', { style: 'color:var(--ink)', text: r.formula }), el('div', { style: 'font-size:12px;color:var(--muted);margin-top:3px', text: r.why })) }
        ], dims, { sortKey: 'weight', sortDir: -1 }).node
      )
    ),
    // 02 Sensitivity
    el('section', { class: 'mono-section', id: 'ms-sensitivity' },
      el('p', { class: 'eyebrow eyebrow-teal', text: '02 · Robustness Check' }),
      el('h2', { class: 'section-title', style: 'margin-bottom:14px', text: 'Testing Rank Stability Against Policy Choices' }),
      sensFig.node
    ),
    // 03 Evidence & Confidence
    el('section', { class: 'mono-section', id: 'ms-evidence' },
      el('p', { class: 'eyebrow', text: '03 · Grading Rubric' }),
      el('h2', { class: 'section-title', style: 'margin-bottom:14px', text: 'Evidence-Strength Definitions & Confidence Penalties' }),
      el('div', { class: 'split-50' },
        el('div', {},
          el('p', { class: 'eyebrow', text: 'Action Evidence Labels' }),
          el('ul', { class: 'footnote-list' },
            el('li', {}, stampEv('Documented'), el('div', { style: 'margin-top:4px', text: 'Stated in an official source for that place or measured directly in official district data.' })),
            el('li', {}, stampEv('Indicated'), el('div', { style: 'margin-top:4px', text: 'A statistical pattern in official data points toward it, beyond sampling chance.' })),
            el('li', {}, stampEv('Hypothesis'), el('div', { style: 'margin-top:4px', text: 'Plausible engineering or enforcement link, but requires local crash/traffic data before acting.' }))
          )
        ),
        el('div', {},
          el('p', { class: 'eyebrow', text: 'District Confidence Penalties (Starts at 1.00)' }),
          el('ul', { class: 'footnote-list' },
            Object.entries(m.confidence.penalties || {}).map(([k, v]) =>
              el('li', { style: 'display:flex;justify-content:space-between;gap:12px' },
                el('span', { text: k.replace(/_/g, ' ') }),
                el('span', { class: 'mono text-red', text: '-' + Number(v).toFixed(2) })
              )
            )
          ),
          el('p', { class: 'figure-caption', text: 'High ≥ 0.80 · Medium ≥ 0.60 · Low < 0.60. Reflects data quality, not rank certainty.' })
        )
      )
    ),
    // 04 Source Register
    el('section', { class: 'mono-section', id: 'ms-sources' },
      el('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:14px' },
        el('div', {},
          el('p', { class: 'eyebrow', text: '04 · Provenance Audit' }),
          el('h2', { class: 'section-title', text: `Data Source Register (${s.count} entries)` })
        ),
        srcChips
      ),
      srcHolder
    ),
    // 05 Limitations & Gaps
    el('section', { class: 'mono-section', id: 'ms-limitations' },
      el('p', { class: 'eyebrow eyebrow-amber', text: '05 · Transparency Guardrails' }),
      el('h2', { class: 'section-title', style: 'margin-bottom:14px', text: 'Known Limitations & Missing Data Needed' }),
      el('div', { class: 'split-50' },
        el('div', {},
          el('p', { class: 'eyebrow', text: 'Current Limitations' }),
          el('ul', { class: 'footnote-list' },
            el('li', { text: 'Relative ranking, not a crash-probability forecast (74 district-year rows cannot beat persistence).' }),
            el('li', { text: 'No district population, VKT, or district-level heavy-vehicle counts available.' }),
            el('li', { text: 'MoRTH NH black spots are historical (2011–13), lack coordinates, and predate district splits.' }),
            el('li', { text: '2024 and 2025 figures are provisional; 2025 covers Jan–Jun only.' }),
            el('li', { text: 'OSM completeness varies; only ~3% of mapped hospitals carry an emergency tag.' })
          )
        ),
        el('div', {},
          el('p', { class: 'eyebrow', text: 'Upgrades Required for Next Version' }),
          el('ul', { class: 'footnote-list' },
            el('li', { text: 'District population estimates to compute deaths per 100,000 residents.' }),
            el('li', { text: 'District-level impacting-vehicle records (trucks, buses, 2W) from SCRB / e-DAR.' }),
            el('li', { text: 'National & State Highway AADT and heavy-vehicle share for exposure normalisation.' }),
            el('li', { text: 'Verified GPS coordinates for current black corridors and 2023 field hotspots.' }),
            el('li', { text: 'IIT Madras CoERS engineering audit reports and hospital trauma-level registry.' })
          )
        )
      )
    ),
    // 06 System & Full Doc
    el('section', { class: 'mono-section', id: 'ms-system' },
      el('p', { class: 'eyebrow', text: '06 · Runtime & Full Reference' }),
      el('h2', { class: 'section-title', style: 'margin-bottom:12px', text: 'System Health & Methodology Document' }),
      el('div', { class: 'inline-stat-row', style: 'margin-bottom:20px' },
        el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'Engine Version' }), el('span', { class: 'v', text: 'v' + (hl.engine_version || '?') })),
        el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'API Status' }), el('span', { class: 'v text-teal', text: hl.status })),
        el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'Live Web Map Layers' }), el('span', { class: 'v', text: hl.map_layers_available.length ? hl.map_layers_available.join(', ') : 'none built' })),
        el('div', { class: 'inline-stat' }, el('span', { class: 'k', text: 'Missing Files' }), el('span', { class: 'v', text: hl.missing.length ? hl.missing.join(', ') : '0 (all present)' }))
      ),
      m.document && el('details', { class: 'acc-row', style: 'border-top:1px solid var(--rule)' },
        el('summary', {}, el('span', { style: 'font-family:var(--font-display);font-size:17px', text: 'Read full docs/methodology.md' }), el('span', { class: 'stamp stamp-neutral', text: 'Expand' })),
        el('div', { class: 'acc-body mono-doc' }, renderSafeMarkdown(m.document))
      )
    )
  );

  return el('div', {},
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap' },
        el('p', { class: 'eyebrow', text: 'Research Documentation & Auditability' }),
        el('h1', { class: 'page-title-md', text: 'Methodology & Sources' }),
        el('p', { class: 'lead', text: 'Every statistic, formula, policy weight, excluded dataset, and known limitation behind RoadRisk AI — documented for transport researchers and government reviewers.' })
      )
    ),
    el('section', { class: 'band band-tight' },
      el('div', { class: 'wrap mono-layout' }, toc, bodyCol)
    )
  );
}

// =========================================================
// NAVIGATION & ROUTER
// =========================================================
const PAGES = [
  { id: 'overview', label: 'Overview', fn: pageOverview },
  { id: 'districts', label: 'Districts', fn: pageDistricts },
  { id: 'blackspots', label: 'Black Spots', fn: pageBlackspots },
  { id: 'heavy', label: 'Heavy Vehicles', fn: pageHeavy },
  { id: 'infra', label: 'Infrastructure', fn: pageInfra },
  { id: 'interventions', label: 'Interventions', fn: pageInterventions },
  { id: 'sources', label: 'Methodology', fn: pageSources }
];

const drawer = document.getElementById('mobile-drawer');
const backdrop = document.getElementById('nav-backdrop');
const openBtn = document.getElementById('open-nav');

function toggleNav(open) {
  drawer.hidden = !open;
  backdrop.hidden = !open;
  openBtn.setAttribute('aria-expanded', String(open));
}
openBtn.addEventListener('click', () => toggleNav(true));
document.getElementById('close-nav').addEventListener('click', () => toggleNav(false));
backdrop.addEventListener('click', () => toggleNav(false));

let routeToken = 0;
async function route() {
  const raw = (location.hash || '#/overview').replace(/^#\/?/, '') || 'overview';
  const [idPart, anchorPart] = raw.split('#');
  const page = PAGES.find(p => p.id === idPart) || PAGES[0];
  const my = ++routeToken;
  toggleNav(false);
  runCleanups();

  document.querySelectorAll('#nav a, #mobile-nav a').forEach(a => {
    const isAct = a.dataset.id === page.id;
    a.classList.toggle('active', isAct);
    if (isAct) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  const view = document.getElementById('view');
  view.replaceChildren(el('div', { class: 'loading-state', text: 'Loading ' + page.label + '…' }));
  PENDING.length = 0;

  try {
    const node = await page.fn();
    if (my !== routeToken) return;
    view.replaceChildren(node);
    const jobs = PENDING.splice(0);
    for (const j of jobs) { try { await j(); } catch (e) { console.error(e); } }
    if (anchorPart) {
      const target = document.getElementById('ms-' + anchorPart);
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo(0, 0);
    }
    window.__renderedPage = page.id;
  } catch (e) {
    if (my === routeToken) {
      view.replaceChildren(el('div', { class: 'wrap band' }, editorialAlert('Load Error', e.message + '. Ensure the FastAPI server is running.', 'red')));
      window.__renderedPage = 'error:' + e.message;
    }
  }
}

async function checkHealth() {
  const pill = document.getElementById('health-pill');
  try {
    const hl = await api('/api/health');
    const ok = hl.status === 'ok';
    pill.className = 'health-status ' + (ok ? 'ok' : 'warn');
    pill.querySelector('.health-label').textContent = ok ? `API v${hl.engine_version || '0.2'}` : 'Degraded';
  } catch (_) {
    pill.className = 'health-status err';
    pill.querySelector('.health-label').textContent = 'Offline';
  }
}

function init() {
  const nav = document.getElementById('nav');
  const mNav = document.getElementById('mobile-nav');
  for (const p of PAGES) {
    nav.append(el('a', { class: 'top-nav-item', href: '#/' + p.id, 'data-id': p.id, text: p.label }));
    mNav.append(el('a', { href: '#/' + p.id, 'data-id': p.id, text: p.label }));
  }
  window.addEventListener('hashchange', route);
  checkHealth();
  route();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
