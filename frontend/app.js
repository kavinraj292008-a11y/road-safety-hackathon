/* RoadRisk AI dashboard. Plain JavaScript; every number comes from /api/*. Data is written to the page with textContent only. */
(() => {
'use strict';
// ---------- helpers ----------
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; n.append(kid.nodeType ? kid : document.createTextNode(String(kid))); }
  return n;
}
const nf = new Intl.NumberFormat('en-IN');
const fInt = v => (v == null || Number.isNaN(v)) ? '–' : nf.format(Math.round(v));
const f1 = v => (v == null || Number.isNaN(v)) ? '–' : Number(v).toFixed(1);
const fPct = v => (v == null || Number.isNaN(v)) ? '–' : (v > 0 ? '+' : '') + Number(v).toFixed(0) + '%';
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
async function api(path) { const r = await fetch(path); if (!r.ok) throw new Error(path + ' returned ' + r.status); return r.json(); }
const PENDING = [];            // chart/map drawing runs after the page is attached to the DOM
const later = fn => PENDING.push(fn);

function badgeBand(b) { return el('span', { class: 'badge ' + ({ High: 'b-high', Medium: 'b-medium' }[b] || 'b-lower'), text: b + ' priority' }); }
function badgeEv(level) {
  const w = (level || '').split(' ')[0];
  return el('span', { class: 'badge ' + ({ Documented: 'b-doc', Indicated: 'b-ind', Hypothesis: 'b-hyp' }[w] || 'b-neutral'), text: level || 'n/a' });
}
function badgeConf(c) { return el('span', { class: 'badge b-neutral', text: 'Confidence: ' + c }); }
function banner(text, err) { return el('div', { class: 'banner' + (err ? ' err' : '') }, text); }

function card(title, meta, ...body) {
  return el('section', { class: 'card' }, title && el('h3', { class: 'card-title', text: title }), meta && el('p', { class: 'card-meta', text: meta }), ...body);
}
function chartCard(o, draw) {
  const plot = el('div', { class: 'plot', style: 'height:' + (o.height || 320) + 'px' });
  const meta = [o.units, o.period, o.granularity, 'Source: ' + o.source].filter(Boolean).join(' · ');
  later(() => { try { draw(plot); } catch (e) { plot.textContent = 'Chart could not be drawn: ' + e.message; } });
  return el('section', { class: 'card' }, el('h3', { class: 'card-title', text: o.title }), el('p', { class: 'card-meta', text: meta }), plot, o.note && el('p', { class: 'card-note', text: o.note }));
}
const PL = { margin: { l: 55, r: 15, t: 10, b: 45 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { family: 'Inter, system-ui, sans-serif', size: 11, color: '#334155' }, legend: { orientation: 'h', y: -0.25 } };
const plot = (div, data, layout) => Plotly.newPlot(div, data, Object.assign({}, PL, layout || {}), { displayModeBar: false, responsive: true });
const C = { red: '#b42318', redLight: '#f97066', amber: '#b54708', green: '#067647', slate: '#475569', slateLight: '#94a3b8', blue: '#1d4ed8' };

function kpi(label, value, sub, src) { return el('div', { class: 'kpi' }, el('div', { class: 'l', text: label }), el('div', { class: 'v', text: value }), sub && el('div', { class: 's', text: sub }), src && el('div', { class: 's', text: 'Source: ' + src })); }

function dataTable(cols, rows, opts) {
  opts = opts || {}; let sortKey = opts.sortKey || null, dir = opts.sortDir || 1; const table = el('table', { class: 'tbl' }); let selected = null;
  const render = () => {
    const data = rows.slice();
    if (sortKey) data.sort((a, b) => { const x = a[sortKey], y = b[sortKey]; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir; });
    table.replaceChildren(
      el('thead', {}, el('tr', {}, cols.map(c => el('th', { class: c.num ? 'num' : '', onclick: c.sortable === false ? null : () => { if (sortKey === c.key) dir = -dir; else { sortKey = c.key; dir = 1; } render(); } }, c.label + (sortKey === c.key ? (dir > 0 ? ' ▲' : ' ▼') : ''))))),
      el('tbody', {}, data.map(r => el('tr', { class: (opts.onRow ? 'clickable ' : '') + (opts.selectedKey && r[opts.selectedKey.k] === opts.selectedKey.v() ? 'sel' : ''), onclick: opts.onRow ? () => { opts.onRow(r); render(); } : null },
        cols.map(c => el('td', { class: c.num ? 'num' : '' }, c.render ? c.render(r) : (c.fmt ? c.fmt(r[c.key]) : (r[c.key] == null || r[c.key] === '' ? '–' : String(r[c.key])))))))));
  };
  render(); return el('div', { class: 'table-wrap', style: opts.maxHeight ? 'max-height:' + opts.maxHeight : null }, table);
}
function select(options, value, onchange, label) {
  const s = el('select', { 'aria-label': label || 'filter', onchange: e => onchange(e.target.value) }, options.map(o => el('option', { value: o.v, selected: o.v === value ? true : null }, o.t)));
  return s;
}
function ul(items) { return el('ul', { class: 'list-disc pl-5 space-y-1 text-sm' }, items.map(t => el('li', { text: t }))); }

// ---------- map ----------
const METRICS = {
  priority_score: { label: 'Priority score (0-100, relative)', unit: 'score', period: 'engine v0.2, inputs 2021-2025 (2025 provisional)', fmt: f1 },
  rate_per_100: { label: 'Deaths per 100 accidents', unit: 'deaths per 100 accidents', period: 'pooled 2021-2023', fmt: f1 },
  mean_annual_deaths: { label: 'Mean annual deaths', unit: 'deaths per year', period: 'mean of 2021-2023', fmt: fInt },
  trend_recent_pct: { label: 'Recent trend in deaths', unit: '% change', period: 'Jan-Jun 2025 vs Jan-Jun 2023 (provisional)', fmt: fPct },
  hotspots_total: { label: 'Field-survey hotspots', unit: 'hotspots identified', period: '2023 field surveys', fmt: fInt }
};
const RAMP = ['#fee5d9', '#fcae91', '#fb6a4a', '#de2d26', '#a50f15'];
function breaksFor(vals) { const v = vals.filter(x => x != null && !Number.isNaN(x)).sort((a, b) => a - b); if (!v.length) return []; return [0.2, 0.4, 0.6, 0.8].map(q => v[Math.min(v.length - 1, Math.floor(q * v.length))]); }
const colorFor = (val, br) => { if (val == null || Number.isNaN(val)) return '#e2e8f0'; let i = 0; while (i < br.length && val > br[i]) i++; return RAMP[i]; };

async function makeMap(container, opt) {
  opt = opt || {};
  const [gj, layers] = await Promise.all([api('/api/map/districts'), api('/api/map/layers')]);
  const map = L.map(container, { scrollWheelZoom: false }).setView([10.9, 78.4], 7);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
  let metric = opt.metric || 'priority_score', poly = null, legend = null; const extra = {};
  const draw = () => {
    if (poly) map.removeLayer(poly); if (legend) map.removeControl(legend);
    const vals = gj.features.map(f => f.properties[metric]); const br = opt.choropleth === false ? [] : breaksFor(vals); const M = METRICS[metric];
    poly = L.geoJSON(gj, {
      style: f => ({ color: '#475569', weight: 1, fillOpacity: opt.choropleth === false ? 0.05 : 0.75, fillColor: opt.choropleth === false ? '#94a3b8' : colorFor(f.properties[metric], br) }),
      onEachFeature: (f, layer) => {
        const p = f.properties; layer.bindTooltip(p.district + (p.priority_rank ? ' · rank ' + p.priority_rank + ' of 37' : '') + (opt.choropleth === false ? '' : ' · ' + M.label + ': ' + (p[metric] == null ? 'no data' : M.fmt(p[metric]))));
        if (opt.onSelect) layer.on('click', () => opt.onSelect(p.district_id));
      }
    }).addTo(map);
    if (opt.choropleth !== false) {
      legend = L.control({ position: 'bottomright' });
      legend.onAdd = () => { const d = el('div', { class: 'legend' }, el('b', { text: M.label }), el('br'), el('span', { text: M.unit + ' · ' + M.period }), el('br'));
        const lo = Math.min(...vals.filter(x => x != null)), hi = Math.max(...vals.filter(x => x != null)); const edges = [lo, ...br, hi];
        RAMP.forEach((c, i) => d.append(el('div', {}, el('i', { style: 'background:' + c }), M.fmt(edges[i]) + ' to ' + M.fmt(edges[i + 1]))));
        d.append(el('div', {}, el('i', { style: 'background:#e2e8f0' }), 'no data')); return d; };
      legend.addTo(map);
    }
  };
  draw();
  const toggles = el('div', { class: 'flex flex-wrap items-center gap-3 text-sm mb-2' });
  if (opt.choropleth !== false) toggles.append(el('label', {}, 'Colour by ', select(Object.entries(METRICS).map(([k, m]) => ({ v: k, t: m.label })), metric, v => { metric = v; draw(); }, 'map metric')));
  if (opt.layers !== false) {
    for (const l of layers.filter(x => x.id !== 'districts')) {
      const cb = el('input', { type: 'checkbox', disabled: l.available ? null : true, onchange: async e => {
        if (!e.target.checked) { if (extra[l.id]) map.removeLayer(extra[l.id]); return; }
        if (!extra[l.id]) { const data = await api(l.url);
          extra[l.id] = L.geoJSON(data, l.type === 'line' ? { style: { color: '#1e293b', weight: 1.2, opacity: 0.8 }, renderer: L.canvas() }
            : { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 3, weight: 0.5, color: l.id === 'hospitals' ? '#b42318' : '#1d4ed8', fillOpacity: 0.7, renderer: L.canvas() }) }); }
        extra[l.id].addTo(map); } });
      toggles.append(el('label', { class: l.available ? '' : 'text-slate-400', title: l.available ? l.attribution : 'Layer not built on this machine: run scripts/build_web_layers.py' }, cb, ' ' + l.label + (l.available ? '' : ' (not built)')));
    }
  }
  container.before(toggles); setTimeout(() => map.invalidateSize(), 50); return map;
}

// ---------- pages ----------
async function pageOverview() {
  const o = await api('/api/overview'); const a = Object.fromEntries(o.annual.map(x => [x.year, x])); const j = o.jan_jun_deaths;
  const chg = (j['2025'] / j['2024'] - 1) * 100;
  const root = el('div', { class: 'space-y-4' });
  root.append(el('div', { class: 'grid grid-cols-2 md:grid-cols-4 gap-3' },
    kpi('Road accidents, 2023', fInt(a[2023].accidents), 'final', 'TN district accident table; matches TN report 2023'),
    kpi('Road deaths, 2023', fInt(a[2023].deaths), f1(a[2023].deaths_per_100_accidents) + ' deaths per 100 accidents', 'same'),
    kpi('Road deaths, 2024', fInt(a[2024].deaths), 'provisional', 'TN report June 2025, Table 8'),
    kpi('Deaths, Jan-Jun 2025', fInt(j['2025']), fPct(chg) + ' vs Jan-Jun 2024 (provisional)', 'TN report June 2025, Table 5(A)'),
    kpi('Field-survey hotspots (2023)', fInt(o.hotspots_2023.identified), fInt(o.hotspots_2023.funded) + ' funded by the Road Safety Fund', 'TN report June 2025, Table 6'),
    kpi('NH black spots (2011-13)', fInt(o.black_spots.nh_spots_2011_13), fInt(o.black_spots.fatalities) + ' recorded fatalities; historical', 'MoRTH memo, 2015'),
    kpi('NH black corridors (2023-25)', fInt(o.black_spots.nh_black_corridors_2023_25_tamil_nadu), 'continuous stretches, not point spots', 'Lok Sabha Q.1878, 30 Jul 2026'),
    kpi('Districts ranked', '37', 'map units (Nagapattinam + Mayiladuthurai combined)', 'engine v' + o.engine.version)));
  const ys = o.yearly_series;
  root.append(el('div', { class: 'grid lg:grid-cols-2 gap-4' },
    chartCard({ title: 'Road accidents and deaths in Tamil Nadu, 2012-2024', units: 'Count per calendar year', period: '2012-2024 (2024 provisional)', granularity: 'State', source: 'TN Road Accident Analysis June 2025, Table 8', height: 330 },
      d => plot(d, [{ x: ys.map(r => r.year), y: ys.map(r => r.total_accidents), type: 'bar', name: 'Accidents', marker: { color: '#cbd5e1' } },
                    { x: ys.map(r => r.year), y: ys.map(r => r.fatalities), type: 'scatter', mode: 'lines+markers', name: 'Deaths', yaxis: 'y2', line: { color: C.red } }],
        { yaxis: { title: 'Accidents' }, yaxis2: { title: 'Deaths', overlaying: 'y', side: 'right' }, xaxis: { tickangle: -45 } })),
    chartCard({ title: 'Ten highest-priority districts', units: 'Relative priority score, 0-100 (higher = look at first)', period: 'engine v' + o.engine.version + ', inputs 2021-2025', granularity: 'District (37 map units)', source: 'RoadRisk AI engine (derived)', height: 330,
      note: 'Order inside this group is not robust: see rank ranges in the District Analysis page.' },
      d => { const t = o.top_priority_districts.slice().reverse();
        plot(d, [{ type: 'bar', orientation: 'h', x: t.map(r => r.priority_score), y: t.map(r => r.district), marker: { color: C.red },
          customdata: t.map(r => [r.priority_rank, r.rank_min, r.rank_max]), hovertemplate: '%{y}: score %{x}<br>rank %{customdata[0]} (range %{customdata[1]}-%{customdata[2]})<extra></extra>' }],
          { margin: { l: 110, r: 15, t: 10, b: 40 }, xaxis: { title: 'Priority score' } }); })));
  root.append(card('How to read this dashboard', null, ul(o.notes.concat(['Every recommendation carries an evidence level (Documented, Indicated or Hypothesis), a source and a confidence rating.',
    'Heavy-vehicle evidence exists at state level only; no district-level heavy-vehicle data was available.'])) ));
  return root;
}

let SELECTED = null;
async function pageDistricts() {
  const list = (await api('/api/districts?limit=500')).items; const root = el('div', { class: 'space-y-4' });
  const detail = el('div', { class: 'space-y-3' }, banner('Select a district on the map or in the table to see why it ranks where it does and what is recommended.'));
  const mapDiv = el('div', { class: 'map', id: 'map' });
  const sel = async id => { SELECTED = id; detail.replaceChildren(el('p', { class: 'text-slate-500 text-sm', text: 'Loading…' })); try { detail.replaceChildren(...renderDetail(await api('/api/districts/' + id))); } catch (e) { detail.replaceChildren(banner(e.message, true)); } };
  root.append(el('div', { class: 'grid lg:grid-cols-5 gap-4' }, el('div', { class: 'lg:col-span-3' }, card('Tamil Nadu districts', 'Colour = selected measure · district level · source: RoadRisk AI engine v0.2 (derived from official data) · boundaries: Survey of India', mapDiv)), el('div', { class: 'lg:col-span-2' }, detail)));
  const cols = [
    { key: 'priority_rank', label: 'Rank', num: true }, { key: 'district', label: 'District' },
    { key: 'priority_band', label: 'Band', render: r => badgeBand(r.priority_band) },
    { key: 'priority_score', label: 'Score', num: true, fmt: f1 }, { key: 'rank_min', label: 'Rank range', render: r => r.rank_min + '-' + r.rank_max },
    { key: 'mean_annual_deaths', label: 'Deaths / year', num: true, fmt: fInt }, { key: 'rate_per_100', label: 'Deaths per 100 accidents', num: true, fmt: f1 },
    { key: 'severity_vs_state', label: 'Severity vs state', render: r => (r.severity_vs_state || '').replace(' average beyond chance', ' (significant)').replace('not distinguishable from state average', 'similar') },
    { key: 'trend_recent_pct', label: 'Trend Jan-Jun 25 vs 23', num: true, fmt: fPct }, { key: 'confidence_level', label: 'Confidence' }];
  root.append(card('All 37 map units', 'Priority is a relative ranking among Tamil Nadu districts · click a row for the explanation · 2025 data provisional', dataTable(cols, list, { sortKey: 'priority_rank', onRow: r => { sel(r.district_id); }, maxHeight: '480px' })));
  later(async () => { await makeMap(mapDiv, { onSelect: id => sel(id) }); });
  if (SELECTED) later(() => sel(SELECTED));
  return root;
}
function renderDetail(d) {
  const s = d.summary, ev = d.evidence, out = [];
  out.push(card(s.district, null,
    el('div', { class: 'flex flex-wrap gap-2 mb-2' }, el('span', { class: 'badge b-neutral', text: 'Rank ' + s.priority_rank + ' of 37' }), badgeBand(s.priority_band), badgeConf(s.confidence_level)),
    el('p', { class: 'text-xs text-slate-500 mb-2', text: 'Rank range across alternative weightings: ' + s.rank_min + '-' + s.rank_max + '. Score ' + f1(s.priority_score) + ' (relative, 0-100).' }),
    el('p', { class: 'text-sm', text: d.explanation })));
  const rows = [['Deaths 2021 / 2022 / 2023', ev.deaths_2021_2022_2023.map(fInt).join(' / ')], ['Accidents 2021 / 2022 / 2023', ev.accidents_2021_2022_2023.map(fInt).join(' / ')],
    ['Deaths per 100 accidents (2021-23)', f1(ev.deaths_per_100_accidents_pooled) + ' (95% interval ' + f1(ev.rate_95_interval[0]) + '-' + f1(ev.rate_95_interval[1]) + ')'], ['Severity vs state average', ev.severity_vs_state],
    ['Deaths Jan-Jun 2023 / 2024 / 2025 (2025 provisional)', ['deaths_jan_jun_2023', 'deaths_jan_jun_2024', 'deaths_jan_jun_2025'].map(k => fInt(d.series.jan_jun[k])).join(' / ')],
    ['Documented NH black spots in legacy district (2011-13)', fInt(ev.blackspots.count_in_legacy_district) + ' spots, ' + fInt(ev.blackspots.fatalities_in_legacy_district_2011_13) + ' fatalities (' + ev.blackspots.legacy_district + ')'],
    ['Field-survey hotspots 2023 (identified / funded)', d.hotspots.hotspots_total != null ? fInt(d.hotspots.hotspots_total) + ' / ' + fInt(d.hotspots.hotspots_funded_by_RSF) : '–'],
    ['Deaths from not wearing helmets, Jan-Jun 2025', d.helmet.deaths_jan_jun_2025 != null ? fInt(d.helmet.deaths_jan_jun_2025) + ' (' + f1(d.helmet.share_of_deaths_pct) + '% of all deaths)' : '–'],
    ['Major road >10 km from a mapped hospital', s.access_gap_pct != null ? f1(s.access_gap_pct) + '%' : '–']];
  out.push(card('Evidence', 'Sources: TN district accident table 2021-23; TN report June 2025 (provisional); MoRTH memo 2015; OpenStreetMap', el('table', { class: 'tbl' }, el('tbody', {}, rows.map(r => el('tr', {}, el('td', { text: r[0] }), el('td', { class: 'num', text: r[1] })))))));
  out.push(chartCard({ title: 'Road deaths by year', units: 'Deaths per calendar year', period: d.series.years[0] + '-' + d.series.years[d.series.years.length - 1], granularity: 'District', source: 'TN district accident table', height: 200 },
    p => plot(p, [{ type: 'bar', x: d.series.years.map(String), y: d.series.deaths, marker: { color: C.slate } }], { margin: { l: 45, r: 10, t: 5, b: 30 }, yaxis: { title: 'Deaths' } })));
  out.push(el('h3', { class: 'font-semibold text-sm pt-1', text: 'Recommended actions (' + d.recommendations.length + ')' }));
  for (const r of d.recommendations) out.push(el('div', { class: 'rec space-y-1' }, el('div', { class: 'font-medium text-sm', text: r.intervention }),
    el('div', { class: 'flex flex-wrap gap-2' }, badgeEv(r.evidence_level), badgeConf(r.confidence)), el('p', { class: 'text-sm', text: r.evidence }),
    el('p', { class: 'text-xs text-slate-500', text: 'Caveat: ' + r.caveat }), el('p', { class: 'text-xs text-slate-500', text: 'Source: ' + r.source })));
  if (d.data_notes.length) out.push(card('Data notes', null, ul(d.data_notes)));
  if (d.blackspots.length) out.push(card('Documented black spots in the legacy district (' + d.blackspots.length + ', historical)', 'Source: MoRTH memo 2015 and TN list 2011 · no coordinates',
    dataTable([{ key: 'black_spot_code', label: 'Code' }, { key: 'location_text', label: 'Location' }, { key: 'total_fatalities_2011_13', label: 'Fatalities 2011-13', num: true, fmt: fInt }, { key: 'morth_priority_tier', label: 'Tier', num: true }], d.blackspots.slice(0, 40), { maxHeight: '260px' })));
  return out;
}

async function pageBlackspots() {
  const [bs, dl, ov] = await Promise.all([api('/api/blackspots?limit=500'), api('/api/districts?limit=500'), api('/api/overview')]); const rows = bs.items; const root = el('div', { class: 'space-y-4' });
  root.append(banner(bs.reporting_note + ' A historical record is not evidence that a location is a black spot today.'));
  root.append(el('div', { class: 'grid grid-cols-2 md:grid-cols-4 gap-3' }, kpi('NH black spots listed', fInt(rows.length), 'fatality data 2011-13', 'MoRTH memo, 8 Oct 2015'), kpi('Recorded fatalities', fInt(rows.reduce((a, r) => a + r.total_fatalities_2011_13, 0)), 'at those 100 spots', 'same'),
    kpi('With documented causes/treatments', fInt(rows.filter(r => r.evidence_level.startsWith('Documented')).length), 'from the 2011 police list', 'TN black-spot list 2011'), kpi('NH black corridors, 2023-25', fInt(ov.black_spots.nh_black_corridors_2023_25_tamil_nadu), 'a different unit (corridors)', 'Lok Sabha Q.1878')));
  const byD = {}; rows.forEach(r => { byD[r.district_2013] = (byD[r.district_2013] || 0) + r.total_fatalities_2011_13; });
  const top = Object.entries(byD).sort((a, b) => b[1] - a[1]).slice(0, 12).reverse();
  const hs = dl.items.filter(r => r.hotspots_total != null).sort((a, b) => b.hotspots_total - a.hotspots_total).slice(0, 15).reverse();
  root.append(el('div', { class: 'grid lg:grid-cols-2 gap-4' },
    chartCard({ title: 'Recorded fatalities at MoRTH-listed NH black spots, by legacy district', units: 'Fatalities, sum over 2011-2013', period: '2011-2013 (historical)', granularity: 'District as of 2013 (before later splits)', source: 'MoRTH OM 08 Oct 2015, Annexure I', height: 360 },
      d => plot(d, [{ type: 'bar', orientation: 'h', x: top.map(t => t[1]), y: top.map(t => t[0]), marker: { color: C.slate } }], { margin: { l: 110, r: 15, t: 10, b: 40 }, xaxis: { title: 'Fatalities' } })),
    chartCard({ title: 'Field-survey hotspots and Road Safety Fund coverage, top 15 districts', units: 'Number of hotspots', period: '2023 field surveys', granularity: 'District', source: 'TN Road Accident Analysis June 2025, Table 6', height: 360, note: 'The report does not state how hotspots were selected; counts partly reflect survey effort.' },
      d => plot(d, [{ type: 'bar', orientation: 'h', name: 'Funded', x: hs.map(r => r.hotspots_funded), y: hs.map(r => r.district), marker: { color: C.green } },
                    { type: 'bar', orientation: 'h', name: 'Not funded', x: hs.map(r => r.hotspots_total - r.hotspots_funded), y: hs.map(r => r.district), marker: { color: C.redLight } }], { barmode: 'stack', margin: { l: 110, r: 15, t: 10, b: 55 }, xaxis: { title: 'Hotspots' } }))));
  const state = { district: '', tier: '', ev: '', q: '' }; const holder = el('div'); const det = el('div');
  const apply = () => { const f = rows.filter(r => (!state.district || r.district_2013 === state.district) && (!state.tier || String(r.morth_priority_tier) === state.tier) && (!state.ev || r.evidence_level.startsWith(state.ev)) && (!state.q || (r.location_text || '').toLowerCase().includes(state.q.toLowerCase())));
    holder.replaceChildren(el('p', { class: 'text-xs text-slate-500 mb-1', text: f.length + ' of ' + rows.length + ' spots shown' }), dataTable([
      { key: 'engine_rank', label: 'Rank', num: true }, { key: 'black_spot_code', label: 'Code' }, { key: 'location_text', label: 'Location (as published)' }, { key: 'nh_no_legacy', label: 'NH (old no.)' }, { key: 'district_2013', label: 'District (2013)' },
      { key: 'total_fatalities_2011_13', label: 'Fatalities 2011-13', num: true, fmt: fInt }, { key: 'morth_priority_tier', label: 'MoRTH tier', num: true }, { key: 'persistent_multi_year', label: 'Multi-year', render: r => r.persistent_multi_year ? 'yes' : 'no' },
      { key: 'evidence_level', label: 'Evidence', render: r => badgeEv(r.evidence_level.startsWith('Documented') ? 'Documented' : 'Location only') }, { key: 'suggested_categories', label: 'Suggested categories' }], f,
      { sortKey: 'engine_rank', maxHeight: '420px', onRow: r => det.replaceChildren(card(r.black_spot_code + ' · ' + r.location_text, 'Historical record · ' + r.district_2013 + ' (2013 district)' + (r.current_district_ambiguous ? ' · current district unknown (later split)' : ''),
        el('p', { class: 'text-sm' }, el('b', { text: 'Documented causes: ' }), r.documented_causes || 'none in source'), el('p', { class: 'text-sm' }, el('b', { text: 'Documented treatments: ' }), r.documented_treatments || 'none in source'),
        el('p', { class: 'text-sm' }, el('b', { text: 'Categories and basis: ' }), r.category_basis || r.suggested_categories), el('p', { class: 'text-xs text-slate-500 mt-1', text: r.status + ' Confidence: ' + r.confidence + '.' }))) })); };
  const dists = [...new Set(rows.map(r => r.district_2013))].sort();
  root.append(card('Black-spot register', 'Source: MoRTH memo 2015 (100 spots) with causes and treatments from the 2011 police list where available · engine rank = MoRTH tier, then fatalities, then persistence',
    el('div', { class: 'flex flex-wrap gap-2 mb-2' }, select([{ v: '', t: 'All districts (2013)' }].concat(dists.map(d => ({ v: d, t: d }))), '', v => { state.district = v; apply(); }, 'district'),
      select([{ v: '', t: 'All MoRTH tiers' }, ...[1, 2, 3, 4, 5].map(t => ({ v: String(t), t: 'Tier ' + t }))], '', v => { state.tier = v; apply(); }, 'tier'),
      select([{ v: '', t: 'All evidence' }, { v: 'Documented', t: 'Documented causes/treatments' }, { v: 'Location', t: 'Location and fatalities only' }], '', v => { state.ev = v; apply(); }, 'evidence'),
      el('input', { type: 'search', placeholder: 'Search location', oninput: e => { state.q = e.target.value; apply(); } })), holder, det));
  apply(); return root;
}

async function pageHeavy() {
  const h = await api('/api/heavy-vehicles'); const root = el('div', { class: 'space-y-4' });
  root.append(banner('State-level evidence only. ' + h.granularity + '. No district-level heavy-vehicle counts are shown or estimated.'));
  const ind = h.impacting_vehicle_indicators_2025; const g = (geo, k) => ind.find(r => r.geography.startsWith(geo) && r.indicator === k);
  const tk = 'deaths_where_truck_lorry_was_impacting_vehicle', bk = 'deaths_where_bus_was_impacting_vehicle', vk = 'share_of_truck_lorry_impact_deaths_that_were_pedestrians_cyclists_two_wheeler_riders';
  root.append(el('div', { class: 'grid grid-cols-2 md:grid-cols-4 gap-3' },
    kpi('Deaths with a truck/lorry as impacting vehicle, 2025', f1(g('Tamil Nadu', tk).share_of_all_deaths_pct) + '%', fInt(g('Tamil Nadu', tk).value) + ' deaths · India ' + f1(g('India', tk).share_of_all_deaths_pct) + '%', 'MoRTH 2025, Annexure 29'),
    kpi('Deaths with a bus as impacting vehicle, 2025', f1(g('Tamil Nadu', bk).share_of_all_deaths_pct) + '%', fInt(g('Tamil Nadu', bk).value) + ' deaths · India ' + f1(g('India', bk).share_of_all_deaths_pct) + '%', 'MoRTH 2025, Annexure 29'),
    kpi('Truck-related deaths that were pedestrians, cyclists or two-wheeler riders', f1(g('Tamil Nadu', vk).share_of_all_deaths_pct) + '%', 'India ' + f1(g('India', vk).share_of_all_deaths_pct) + '%', 'MoRTH 2025, Annexure 29'),
    kpi('Truck/lorry accidents, 2023', fInt(h.vehicle_type_2022_2023.find(r => r.vehicle_type === 'Truck / Lorry' && r.year === 2023).accidents), '+' + f1(h.vehicle_type_2022_2023.find(r => r.vehicle_type === 'Truck / Lorry' && r.year === 2023).accidents_change_pct_recomputed) + '% vs 2022', 'TN report 2023, Table-12')));
  const vt = h.vehicle_type_2022_2023, types = [...new Set(vt.filter(r => r.vehicle_type !== 'TOTAL').map(r => r.vehicle_type))];
  const at = (t, y, k) => (vt.find(r => r.vehicle_type === t && r.year === y) || {})[k];
  const r23 = vt.filter(r => r.year === 2023).slice().sort((a, b) => a.deaths_per_100_accidents - b.deaths_per_100_accidents);
  const victims = h.truck_impact_deaths_by_victim_2025.slice().sort((a, b) => a.deaths - b.deaths);
  const rt = h.road_type_jan_jun.filter(r => !/^total/i.test(r.road_type));
  root.append(el('div', { class: 'grid lg:grid-cols-2 gap-4' },
    chartCard({ title: 'Road deaths by vehicle type, 2022 and 2023', units: 'Deaths per year', period: '2022 and 2023', granularity: 'State', source: 'TN Road Accident Analysis 2023, Table-12 (SCRB)', height: 340, note: 'Each accident is assigned one vehicle category; the report does not say whether it is the vehicle at fault or the vehicle hit.' },
      d => plot(d, [2022, 2023].map((y, i) => ({ type: 'bar', name: String(y), x: types, y: types.map(t => at(t, y, 'deaths')), marker: { color: i ? C.red : C.slateLight } })), { barmode: 'group', margin: { l: 55, r: 10, t: 10, b: 110 }, xaxis: { tickangle: -30 }, yaxis: { title: 'Deaths' } })),
    chartCard({ title: 'Deaths per 100 accidents by vehicle type, 2023', units: 'Deaths per 100 accidents', period: '2023', granularity: 'State', source: 'TN Road Accident Analysis 2023, Table-12 (SCRB)', height: 340, note: 'Rates for categories with few accidents (for example Others) are unstable.' },
      d => plot(d, [{ type: 'bar', orientation: 'h', x: r23.map(r => r.deaths_per_100_accidents), y: r23.map(r => r.vehicle_type === 'TOTAL' ? 'All vehicles' : r.vehicle_type), marker: { color: r23.map(r => r.vehicle_type === 'TOTAL' ? '#0f172a' : C.red) } }], { margin: { l: 210, r: 15, t: 10, b: 40 }, xaxis: { title: 'Deaths per 100 accidents' } })),
    chartCard({ title: 'Deaths in which a truck/lorry was the impacting vehicle, by victim group', units: 'Deaths', period: '2025 (calendar year)', granularity: 'State', source: 'MoRTH Road Accidents in India 2025, Annexure 29', height: 340, note: 'This is the number of people killed by trucks, split by who they were. It is not the number of truck occupants killed.' },
      d => plot(d, [{ type: 'bar', orientation: 'h', x: victims.map(r => r.deaths), y: victims.map(r => r.victim_group), marker: { color: C.slate } }], { margin: { l: 190, r: 15, t: 10, b: 40 }, xaxis: { title: 'Deaths' } })),
    chartCard({ title: 'Road deaths by road type, January-June 2024 and 2025', units: 'Deaths in six months', period: 'Jan-Jun 2024 and 2025 (provisional)', granularity: 'State', source: 'TN Road Accident Analysis June 2025, Table 15', height: 340 },
      d => plot(d, [{ type: 'bar', name: 'Jan-Jun 2024', x: rt.map(r => r.road_type), y: rt.map(r => r.deaths_upto_jun_2024_p), marker: { color: C.slateLight } }, { type: 'bar', name: 'Jan-Jun 2025', x: rt.map(r => r.road_type), y: rt.map(r => r.deaths_upto_jun_2025_p), marker: { color: C.red } }],
        { barmode: 'group', margin: { l: 55, r: 10, t: 10, b: 110 }, xaxis: { tickangle: -25 }, yaxis: { title: 'Deaths' } }))));
  const lc = h.licence_suspensions, ks = [['over_speed', 'Over-speed'], ['overload_goods_carriage', 'Overloading (goods vehicles)'], ['carrying_persons_goods_carriage', 'Carrying people in goods vehicles'], ['mobile_phone_use', 'Mobile phone use'], ['drunken_driving', 'Drunken driving'], ['red_light_jumping', 'Red-light jumping']];
  root.append(chartCard({ title: 'Driving-licence suspensions by violation', units: 'Licences suspended (enforcement activity, not crash outcomes)', period: '2017-2024; last bar Jan-Jun 2025 only', granularity: 'State', source: 'TN Road Accident Analysis June 2025, Table 17', height: 340 },
    d => plot(d, ks.map(([k, n], i) => ({ type: 'bar', name: n, x: lc.map(r => String(r.year).replace(/\s*\(.*\)/, ' (Jan-Jun)')), y: lc.map(r => r[k]), marker: { color: ['#475569', C.red, '#f97066', '#94a3b8', '#b54708', '#cbd5e1'][i] } })), { barmode: 'stack', margin: { l: 60, r: 10, t: 10, b: 90 } })));
  root.append(card('Statewide programmes supported by the evidence', 'Not targeted by district: the evidence is statewide', el('div', { class: 'grid md:grid-cols-2 gap-3' }, h.programmes.map(p => el('div', { class: 'rec space-y-1' }, el('div', { class: 'font-medium text-sm', text: p.programme }), badgeEv(p.evidence_level), el('p', { class: 'text-sm', text: p.evidence }), el('p', { class: 'text-xs text-slate-500', text: 'Source: ' + p.source }))))));
  root.append(card('Definitions and cautions', null, ul(h.definitions)));
  return root;
}

async function pageInfra() {
  const o = await api('/api/infrastructure'); const rows = o.district_indicators; const root = el('div', { class: 'space-y-4' });
  root.append(banner(o.caveats.join(' ')));
  const mapDiv = el('div', { class: 'map', id: 'infra-map' });
  root.append(card('Infrastructure map', 'District outlines with optional OpenStreetMap layers (toggle above the map) · source: OpenStreetMap contributors (ODbL), extract of 2026-12-14', mapDiv));
  later(async () => { await makeMap(mapDiv, { choropleth: false }); });
  const t15 = rows.slice().sort((a, b) => b.major_road_km_per_100km2 - a.major_road_km_per_100km2).slice(0, 15).reverse();
  const hh = rows.slice().sort((a, b) => b.hospitals_mapped - a.hospitals_mapped).slice(0, 15).reverse();
  const gp = rows.filter(r => r.pct_major_road_gt10km_from_hospital > 0).sort((a, b) => a.pct_major_road_gt10km_from_hospital - b.pct_major_road_gt10km_from_hospital);
  root.append(el('div', { class: 'grid lg:grid-cols-3 gap-4' },
    chartCard({ title: 'Major-road density, top 15 districts', units: 'km of motorway/trunk/primary road per 100 km2', period: 'OSM extract 2026-12-14', granularity: 'District', source: 'OpenStreetMap (derived)', height: 380 },
      d => plot(d, [{ type: 'bar', orientation: 'h', x: t15.map(r => r.major_road_km_per_100km2), y: t15.map(r => r.district), marker: { color: C.slate } }], { margin: { l: 110, r: 10, t: 10, b: 40 }, xaxis: { title: 'km per 100 km2' } })),
    chartCard({ title: 'Mapped hospitals, top 15 districts', units: 'Number of features', period: 'OSM extract 2026-12-14', granularity: 'District', source: 'OpenStreetMap (derived)', height: 380, note: 'Includes every feature tagged as a hospital; only about 3% carry an emergency tag, so trauma capability is unknown.' },
      d => plot(d, [{ type: 'bar', orientation: 'h', name: 'All mapped hospitals', x: hh.map(r => r.hospitals_mapped), y: hh.map(r => r.district), marker: { color: C.slateLight } }, { type: 'bar', orientation: 'h', name: 'With emergency tag', x: hh.map(r => r.hospitals_emergency_tagged), y: hh.map(r => r.district), marker: { color: C.red } }], { barmode: 'group', margin: { l: 110, r: 10, t: 10, b: 60 } })),
    chartCard({ title: 'Major road far from a mapped hospital', units: '% of major-road length more than 10 km (straight line) from any mapped hospital', period: 'OSM extract 2026-12-14', granularity: 'District (only districts above 0%)', source: 'OpenStreetMap (derived)', height: 380, note: 'No major road in any district is more than 20 km from a mapped hospital.' },
      d => plot(d, [{ type: 'bar', orientation: 'h', x: gp.map(r => r.pct_major_road_gt10km_from_hospital), y: gp.map(r => r.district), marker: { color: C.amber } }], { margin: { l: 110, r: 10, t: 10, b: 40 }, xaxis: { title: '% of major-road length' } }))));
  const cols = [{ key: 'district', label: 'District' }, { key: 'major_road_km', label: 'Major road km', num: true, fmt: fInt }, { key: 'major_road_km_per_100km2', label: 'Major road km per 100 km2', num: true, fmt: f1 }, { key: 'hospitals_mapped', label: 'Hospitals mapped', num: true, fmt: fInt },
    { key: 'hospitals_emergency_tagged', label: 'With emergency tag', num: true, fmt: fInt }, { key: 'clinics_mapped', label: 'Clinics', num: true, fmt: fInt }, { key: 'fuel_stations_mapped', label: 'Fuel stations', num: true, fmt: fInt }, { key: 'rest_areas_mapped', label: 'Rest areas', num: true, fmt: fInt },
    { key: 'parking_hgv_tagged', label: 'HGV-tagged parking', num: true, fmt: fInt }, { key: 'junction_features_mapped', label: 'Junction features', num: true, fmt: fInt }, { key: 'pct_major_road_gt10km_from_hospital', label: '% major road >10 km from hospital', num: true, fmt: f1 }];
  root.append(card('District infrastructure indicators', 'Counts are what is mapped in OpenStreetMap, not what exists · source: OpenStreetMap contributors, derived by RoadRisk AI', dataTable(cols, rows, { sortKey: 'district', maxHeight: '460px' })));
  if (o.osm_layer_counts) root.append(card('Extracted OSM layers', 'Features inside Tamil Nadu, after validation', dataTable([{ key: 'layer', label: 'Layer' }, { key: 'in_tn', label: 'In Tamil Nadu', num: true, fmt: fInt }, { key: 'all', label: 'Extracted incl. border strip', num: true, fmt: fInt }],
    Object.entries(o.osm_layer_counts).map(([k, v]) => ({ layer: k, in_tn: v.features_in_tamil_nadu, all: v.features_total_extracted })))));
  else root.append(banner(o.osm_layer_counts_note || 'Layer counts unavailable.'));
  return root;
}

async function pageInterventions() {
  const o = await api('/api/interventions?limit=500'); const rows = o.items; const root = el('div', { class: 'space-y-4' }); const st = { ev: '', cat: '', q: '', conf: '' }; const holder = el('div');
  root.append(banner('Each recommendation is labelled by how strong its evidence is. "Hypothesis" means plausible but needing local data first. Nothing is recommended without a source.'));
  root.append(card('Evidence levels', null, el('div', { class: 'grid md:grid-cols-3 gap-3' }, Object.entries(o.evidence_levels).map(([k, v]) => el('div', {}, badgeEv(k), el('p', { class: 'text-sm mt-1', text: v }))))));
  const cats = [...new Set(rows.flatMap(r => r.categories.split('; ').filter(Boolean)))].sort();
  const apply = () => { const f = rows.filter(r => (!st.ev || r.evidence_level.startsWith(st.ev)) && (!st.cat || r.categories.includes(st.cat)) && (!st.conf || r.confidence === st.conf) && (!st.q || r.district.toLowerCase().includes(st.q.toLowerCase())));
    holder.replaceChildren(el('p', { class: 'text-xs text-slate-500 mb-1', text: f.length + ' of ' + rows.length + ' recommendations' }), dataTable([{ key: 'priority_rank', label: 'District rank', num: true }, { key: 'district', label: 'District' }, { key: 'intervention', label: 'Recommended action' },
      { key: 'evidence_level', label: 'Evidence', render: r => badgeEv(r.evidence_level) }, { key: 'confidence', label: 'Confidence' }, { key: 'evidence', label: 'Why (evidence)' }, { key: 'caveat', label: 'Caveat' }, { key: 'source', label: 'Source' }], f, { sortKey: 'priority_rank', maxHeight: '640px' })); };
  root.append(card('District recommendations', 'Rule-based; engine v0.2 · evidence from official data · 2025 data provisional',
    el('div', { class: 'flex flex-wrap gap-2 mb-2' }, select([{ v: '', t: 'All evidence levels' }, { v: 'Documented', t: 'Documented' }, { v: 'Indicated', t: 'Indicated' }, { v: 'Hypothesis', t: 'Hypothesis' }], '', v => { st.ev = v; apply(); }, 'evidence level'),
      select([{ v: '', t: 'All categories' }, ...cats.map(c => ({ v: c, t: c }))], '', v => { st.cat = v; apply(); }, 'category'), select([{ v: '', t: 'All confidence' }, { v: 'High', t: 'High' }, { v: 'Medium', t: 'Medium' }, { v: 'Low', t: 'Low' }], '', v => { st.conf = v; apply(); }, 'confidence'),
      el('input', { type: 'search', placeholder: 'Search district', oninput: e => { st.q = e.target.value; apply(); } })), holder));
  apply();
  root.append(card('Statewide programmes', 'Evidence is statewide, so these are not targeted by district', el('div', { class: 'grid md:grid-cols-2 gap-3' }, o.statewide_programmes.map(p => el('div', { class: 'rec space-y-1' }, el('div', { class: 'font-medium text-sm', text: p.programme }), badgeEv(p.evidence_level), el('p', { class: 'text-sm', text: p.evidence }), el('p', { class: 'text-xs text-slate-500', text: 'Source: ' + p.source }))))));
  return root;
}

async function pageSources() {
  const [s, m, hl, ov] = await Promise.all([api('/api/sources'), api('/api/methodology'), api('/api/health'), api('/api/overview')]); const root = el('div', { class: 'space-y-4' });
  root.append(card('Data categories', 'Verified public data, derived indicators and simulated data are never mixed', el('div', { class: 'grid md:grid-cols-4 gap-3' }, Object.entries(s.categories).map(([k, v]) => el('div', {}, el('b', { class: 'text-sm', text: k }), el('p', { class: 'text-sm', text: v }))))));
  root.append(card('Sources (' + s.count + ')', 'Every figure in the dashboard traces to one of these', dataTable([{ key: 'id', label: 'ID' }, { key: 'category', label: 'Category' }, { key: 'title', label: 'Dataset' }, { key: 'publisher', label: 'Publisher' }, { key: 'period', label: 'Period' }, { key: 'granularity', label: 'Granularity' },
    { key: 'verification', label: 'Verification' }, { key: 'caveats', label: 'Caveats' }], s.items, { maxHeight: '600px', sortKey: 'id' })));
  root.append(card('Priority score: dimensions and weights', 'Engine v' + m.version + ' · ' + m.normalisation + '. ' + m.purpose, dataTable([{ key: 'label', label: 'Dimension' }, { key: 'weight', label: 'Weight', num: true }, { key: 'formula', label: 'Measure' }, { key: 'why', label: 'Why this weight' }],
    Object.values(m.dimensions), { sortable: false })));
  const sens = ov.engine.sensitivity;
  root.append(card('Robustness of the ranking', 'Rank correlation (Spearman) and overlap of the top 10 under alternative weightings · the weights are policy choices, so the ranking is tested against other choices', dataTable([{ key: 'name', label: 'Alternative weighting' }, { key: 'rho', label: 'Rank correlation with default', num: true, fmt: v => v.toFixed(2) }, { key: 'overlap', label: 'Top-10 districts unchanged (of 10)', num: true }],
    Object.entries(sens).map(([k, v]) => ({ name: k.replace(/_/g, ' '), rho: v.spearman_vs_default, overlap: v.top10_overlap_with_default })), { sortable: false })));
  root.append(card('Known limitations', null, ul(['A relative ranking, not a crash-probability model; no machine-learning model has been trained, because the available district-year data (74 learning rows) cannot beat a "same as last year" forecast.',
    'No district population, traffic volume or district-level heavy-vehicle data, so burden favours large districts and heavy-vehicle evidence is state level.', 'Black-spot data are historical (2011-13), have no coordinates, and use districts that were later split.',
    '2024 and 2025 figures are provisional; 2025 covers January-June.', 'Unexplained 2021-22 jumps for Chengalpattu, Thiruvallur and Chennai.', 'OpenStreetMap completeness is unknown; about 3% of hospitals carry an emergency tag.',
    'Not yet implemented: PostGIS database, React/TypeScript frontend, road-segment scoring.'])));
  root.append(card('System status', 'Engine v' + (hl.engine_version || '?') + ' · ' + hl.status, el('p', { class: 'text-sm', text: 'Map layers built on this machine: ' + (hl.map_layers_available.join(', ') || 'none (run scripts/build_web_layers.py)') }),
    hl.missing.length ? ul(hl.missing.map(x => 'Missing data file: ' + x)) : el('p', { class: 'text-sm', text: 'All required data files are present.' })));
  if (m.document) root.append(el('details', { class: 'card' }, el('summary', { class: 'cursor-pointer text-sm font-semibold', text: 'Full methodology document' }), el('pre', { class: 'text-xs whitespace-pre-wrap mt-2', text: m.document })));
  return root;
}

// ---------- router ----------
const PAGES = [['overview', 'Overview', pageOverview], ['districts', 'District Analysis', pageDistricts], ['blackspots', 'Black-Spot Intelligence', pageBlackspots], ['heavy', 'Heavy-Vehicle Safety', pageHeavy],
  ['infra', 'Infrastructure Assessment', pageInfra], ['interventions', 'Intervention Prioritisation', pageInterventions], ['sources', 'Data Sources and Methodology', pageSources]];
let token = 0;
async function route() {
  const id = (location.hash || '#/overview').replace(/^#\/?/, '') || 'overview'; const page = PAGES.find(p => p[0] === id) || PAGES[0]; const my = ++token; const view = document.getElementById('view');
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.dataset.id === page[0]));
  view.replaceChildren(el('p', { class: 'text-slate-500', text: 'Loading…' })); PENDING.length = 0;
  try { const node = await page[2](); if (my !== token) return; view.replaceChildren(node); const jobs = PENDING.splice(0); for (const j of jobs) { try { await j(); } catch (e) { console.error(e); } } window.__renderedPage = page[0]; }
  catch (e) { if (my === token) { view.replaceChildren(banner('This page could not be loaded: ' + e.message + '. Is the API running (uvicorn backend.app.main:app)?', true)); window.__renderedPage = 'error:' + e.message; } }
}
function init() { const nav = document.getElementById('nav'); PAGES.forEach(p => nav.append(el('a', { href: '#/' + p[0], 'data-id': p[0], text: p[1] }))); window.addEventListener('hashchange', route); route(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
