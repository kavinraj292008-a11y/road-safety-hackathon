/* RoadRisk AI — Institutional Civic Analytics Frontend
 * Plain JavaScript; every figure is fetched from /api/*.
 * All data text is written with textContent only.
 */
(() => {
'use strict';

// ---------- DOM & SVG helpers ----------
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return n;
}

function svgIcon(paths, size = 16) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.9');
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
  overview: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z'],
  districts: ['M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7'],
  blackspots: ['M12 9v4', 'M12 17h.01', 'M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z'],
  heavy: ['M1 3h15v13H1z', 'M16 8h4l3 3v5h-7V8z', 'M5.5 21a2.5 2.5 0 100-5 2.5 2.5 0 000 5z', 'M18.5 21a2.5 2.5 0 100-5 2.5 2.5 0 000 5z'],
  infra: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
  interventions: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11'],
  sources: ['M4 19.5A2.5 2.5 0 016.5 17H20', 'M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z'],
  expand: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
  download: ['M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  info: ['M12 16v-4', 'M12 8h.01', 'M22 12A10 10 0 112 12a10 10 0 0120 0z']
};

const nf = new Intl.NumberFormat('en-IN');
const fInt = v => (v == null || Number.isNaN(Number(v))) ? '–' : nf.format(Math.round(Number(v)));
const f1 = v => (v == null || Number.isNaN(Number(v))) ? '–' : Number(v).toFixed(1);
const fPct = v => (v == null || Number.isNaN(Number(v))) ? '–' : (Number(v) > 0 ? '+' : '') + Number(v).toFixed(0) + '%';
const shortLabel = (s, max = 22) => {
  const str = String(s || '');
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
};

async function api(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(path + ' returned ' + r.status);
  return r.json();
}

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

// ---------- Modal Lightbox ----------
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

// ---------- Badges & UI primitives ----------
function badgeBand(b) {
  return el('span', { class: 'badge ' + ({ High: 'b-high', Medium: 'b-medium' }[b] || 'b-lower'), text: b });
}
function badgeEv(level) {
  const w = (level || '').split(' ')[0];
  return el('span', { class: 'badge ' + ({ Documented: 'b-doc', Indicated: 'b-ind', Hypothesis: 'b-hyp' }[w] || 'b-neutral'), text: level || 'n/a' });
}
function badgeConf(c) {
  return el('span', { class: 'badge b-neutral', text: 'Conf: ' + c });
}
function notice(text, kind = '') {
  return el('div', { class: 'notice' + (kind ? ' ' + kind : '') }, svgIcon(ICONS.info, 15), el('span', { text }));
}

function kpi(label, value, sub, opts) {
  opts = opts || {};
  const cls = 'kpi' + (opts.accent ? ' accent-' + opts.accent : '');
  const infoBtn = opts.source ? el('button', {
    class: 'icon-btn',
    title: 'Source: ' + opts.source,
    'aria-label': 'Source: ' + opts.source,
    onclick: () => openModal(label, 'Metric source & definition', body => {
      body.append(el('p', { style: 'margin:0;font-size:13.5px;color:#334155', text: 'Source: ' + opts.source }));
      if (sub) body.append(el('p', { style: 'margin:8px 0 0;font-size:12.5px;color:#64748b', text: 'Context: ' + sub }));
    })
  }, svgIcon(ICONS.info, 14)) : null;

  return el('div', { class: cls },
    el('div', { class: 'kpi-top' }, el('span', { class: 'kpi-label', text: label }), infoBtn),
    el('div', { class: 'kpi-val', text: value }),
    sub && el('div', { class: 'kpi-sub', title: sub, text: sub })
  );
}

function card(title, meta, ...body) {
  return el('section', { class: 'card' },
    (title || meta) && el('div', { class: 'card-head' },
      el('div', {}, title && el('h3', { class: 'card-title', text: title }), meta && el('p', { class: 'card-meta', text: meta }))
    ),
    ...body
  );
}

// ---------- Bulletproof Responsive Plotly Wrapper ----------
const C = {
  navy: '#16324f',
  red: '#b42318',
  redLight: '#f08c84',
  amber: '#b45309',
  green: '#0f766e',
  slate: '#475569',
  slateLight: '#cbd5e1',
  slateMid: '#94a3b8'
};

function mergeLayout(base, extra, width, height) {
  const out = Object.assign({
    autosize: true,
    width: Math.max(240, Math.floor(width || 400)),
    height: height || 320,
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'IBM Plex Sans, system-ui, sans-serif', size: 11.5, color: '#334155' },
    hoverlabel: { bgcolor: '#0f172a', bordercolor: '#0f172a', font: { color: '#ffffff', size: 12, family: 'IBM Plex Sans, sans-serif' } },
    margin: { l: 54, r: 18, t: 14, b: 44 },
    legend: { orientation: 'h', x: 0, y: 1.12, xanchor: 'left', bgcolor: 'rgba(0,0,0,0)', font: { size: 11 } },
    xaxis: { gridcolor: '#f1f5f9', zerolinecolor: '#e2e8f0', automargin: true },
    yaxis: { gridcolor: '#f1f5f9', zerolinecolor: '#e2e8f0', automargin: true }
  }, extra || {});

  out.margin = Object.assign({ l: 54, r: 18, t: 14, b: 44 }, (extra && extra.margin) || {});
  out.xaxis = Object.assign({ gridcolor: '#f1f5f9', zerolinecolor: '#e2e8f0', automargin: true }, (extra && extra.xaxis) || {});
  out.yaxis = Object.assign({ gridcolor: '#f1f5f9', zerolinecolor: '#e2e8f0', automargin: true }, (extra && extra.yaxis) || {});
  if (extra && extra.yaxis2) {
    out.yaxis2 = Object.assign({ overlaying: 'y', side: 'right', showgrid: false, automargin: true }, extra.yaxis2);
  }
  if (extra && extra.legend) {
    out.legend = Object.assign({ orientation: 'h', x: 0, y: 1.12, xanchor: 'left' }, extra.legend);
  }
  return out;
}

function renderPlot(div, spec, opts) {
  opts = opts || {};
  const h = opts.height || 320;
  const drawAtWidth = (w) => {
    const safeW = Math.max(240, Math.floor(w));
    const built = typeof spec === 'function' ? spec(safeW) : spec;
    const layout = mergeLayout(null, built.layout, safeW, h);
    Plotly.newPlot(div, built.data, layout, { displayModeBar: false, responsive: false }).then(() => {
      if (built.onClick && typeof div.on === 'function') {
        div.on('plotly_click', built.onClick);
      }
    });
  };

  requestAnimationFrame(() => {
    const shell = div.parentElement || div;
    const w = shell.clientWidth || div.clientWidth || 480;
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

function chartCard(o, buildSpec) {
  const height = o.height || 310;
  const plotDiv = el('div', { class: 'plot', role: 'img', 'aria-label': o.title, style: 'height:' + height + 'px' });
  const shell = el('div', { class: 'plot-shell' }, plotDiv);
  const shortMeta = [o.period, o.granularity].filter(Boolean).join(' · ');
  const fullMeta = [o.units, o.period, o.granularity, o.source ? 'Source: ' + o.source : ''].filter(Boolean).join(' · ');

  const expandBtn = el('button', {
    class: 'icon-btn',
    title: 'Expand chart',
    'aria-label': 'Expand ' + o.title,
    onclick: () => openModal(o.title, fullMeta, body => {
      const mPlot = el('div', { class: 'plot', style: 'height:500px;width:100%' });
      const mShell = el('div', { class: 'plot-shell' }, mPlot);
      body.append(mShell);
      if (o.note) body.append(el('p', { class: 'card-note', text: o.note }));
      requestAnimationFrame(() => {
        const mw = Math.max(300, Math.floor(mShell.clientWidth || 900));
        const built = buildSpec(mw);
        const layout = mergeLayout(null, built.layout, mw, 500);
        Plotly.newPlot(mPlot, built.data, layout, { displayModeBar: true, displaylogo: false, modeBarButtonsToRemove: ['lasso2d', 'select2d'] });
      });
      return () => { try { Plotly.purge(mPlot); } catch (_) {} };
    })
  }, svgIcon(ICONS.expand, 14));

  const dlBtn = el('button', {
    class: 'icon-btn',
    title: 'Download PNG',
    'aria-label': 'Download ' + o.title + ' as PNG',
    onclick: () => {
      const fn = (o.title || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      Plotly.downloadImage(plotDiv, { format: 'png', width: 1200, height: 680, scale: 2, filename: fn });
    }
  }, svgIcon(ICONS.download, 14));

  const infoBtn = el('button', {
    class: 'icon-btn',
    title: fullMeta,
    'aria-label': 'Data source and notes',
    onclick: () => openModal(o.title, 'Chart metadata & source', body => {
      body.append(el('p', { style: 'margin:0;font-size:13px;color:#334155', text: fullMeta }));
      if (o.note) body.append(el('p', { style: 'margin:10px 0 0;font-size:12.5px;color:#64748b', text: 'Note: ' + o.note }));
    })
  }, svgIcon(ICONS.info, 14));

  later(() => {
    try { renderPlot(plotDiv, buildSpec, { height }); }
    catch (e) { plotDiv.textContent = 'Chart unavailable: ' + e.message; }
  });

  return el('section', { class: 'card' },
    el('div', { class: 'card-head' },
      el('div', {}, el('h3', { class: 'card-title', text: o.title }), shortMeta && el('p', { class: 'card-meta', text: shortMeta })),
      el('div', { class: 'card-actions' }, infoBtn, dlBtn, expandBtn)
    ),
    shell,
    o.note && el('p', { class: 'card-note', text: o.note })
  );
}

// ---------- Interactive Pipeline Flowchart ----------
const PIPELINE_STAGES = [
  {
    num: '01 · Ingest',
    title: 'Official Public Data',
    brief: 'MoRTH, TN Police/SCRB, Survey of India & OSM',
    detail: 'Combines verified state & district crash tables (2021–2025 provisional), MoRTH historical NH black-spot records, 2023 Road Safety Fund hotspots, and OpenStreetMap road/hospital extracts. Zero simulated data.'
  },
  {
    num: '02 · Reconcile',
    title: 'Validation & Crosswalk',
    brief: '37 map units · split-district alignment',
    detail: 'Cross-checks totals against published reports and aligns newer district splits (Nagapattinam + Mayiladuthurai combined to match Survey of India geometry; 2013 legacy districts flagged for historical black spots).'
  },
  {
    num: '03 · Score',
    title: '5-Dimension Risk Engine',
    brief: 'Burden 30% · Severity 30% · Hazards 20% · Trend 15% · Access 5%',
    detail: 'Normalises five transparent policy dimensions into a 0–100 relative priority score and runs sensitivity tests across alternative weightings to expose rank ranges and confidence.'
  },
  {
    num: '04 · Act',
    title: 'Evidence-Graded Actions',
    brief: 'Documented · Indicated · Hypothesis',
    detail: 'Maps each district and statewide profile to concrete safety interventions, tagging every action with its evidence strength, confidence rating, caveat, and primary source.'
  }
];

function buildFlowchartSVG() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 960 220');
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'RoadRisk AI four-stage decision pipeline flowchart');
  svg.style.display = 'block';
  svg.style.maxWidth = '100%';

  const defs = document.createElementNS(ns, 'defs');
  const marker = document.createElementNS(ns, 'marker');
  marker.setAttribute('id', 'arr');
  marker.setAttribute('viewBox', '0 0 10 10');
  marker.setAttribute('refX', '8');
  marker.setAttribute('refY', '5');
  marker.setAttribute('markerWidth', '7');
  marker.setAttribute('markerHeight', '7');
  marker.setAttribute('orient', 'auto-start-reverse');
  const mp = document.createElementNS(ns, 'path');
  mp.setAttribute('d', 'M 0 1 L 10 5 L 0 9 z');
  mp.setAttribute('fill', '#16324f');
  marker.appendChild(mp);
  defs.appendChild(marker);
  svg.appendChild(defs);

  const boxes = [
    { x: 16, y: 34, w: 204, h: 152, tag: '01 · INGEST', title: 'Official Data', lines: ['MoRTH 2021–2025', 'TN Police / SCRB', 'Survey of India', 'OpenStreetMap'] },
    { x: 256, y: 34, w: 204, h: 152, tag: '02 · RECONCILE', title: 'Validation', lines: ['Report total checks', '37 map unit crosswalk', '2013 legacy flags', 'Confidence grading'] },
    { x: 496, y: 34, w: 204, h: 152, tag: '03 · SCORE', title: 'Risk Engine v0.2', lines: ['Burden (30%) · Sev (30%)', 'Hazards (20%) · Trend (15%)', 'Hospital Gap (5%)', 'Weight sensitivity'] },
    { x: 736, y: 34, w: 208, h: 152, tag: '04 · ACT', title: 'Interventions', lines: ['Documented actions', 'Indicated actions', 'Hypothesis checks', 'Statewide programmes'] }
  ];

  boxes.forEach((b, i) => {
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', b.x); rect.setAttribute('y', b.y);
    rect.setAttribute('width', b.w); rect.setAttribute('height', b.h);
    rect.setAttribute('rx', '8');
    rect.setAttribute('fill', i === 2 ? '#eef3f8' : '#ffffff');
    rect.setAttribute('stroke', i === 2 ? '#16324f' : '#cbd5e1');
    rect.setAttribute('stroke-width', i === 2 ? '1.8' : '1.2');
    svg.appendChild(rect);

    const addT = (txt, x, y, size, weight, color, mono) => {
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', x); t.setAttribute('y', y);
      t.setAttribute('font-size', size);
      t.setAttribute('font-weight', weight);
      t.setAttribute('fill', color);
      t.setAttribute('font-family', mono ? 'IBM Plex Mono, monospace' : 'IBM Plex Sans, sans-serif');
      t.textContent = txt;
      svg.appendChild(t);
    };
    addT(b.tag, b.x + 14, b.y + 26, '10.5', '600', '#16324f', true);
    addT(b.title, b.x + 14, b.y + 48, '14', '700', '#0f172a', false);
    b.lines.forEach((ln, li) => addT('• ' + ln, b.x + 14, b.y + 76 + li * 22, '11.5', '400', '#475569', false));

    if (i < boxes.length - 1) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', b.x + b.w + 4); line.setAttribute('y1', 110);
      line.setAttribute('x2', boxes[i + 1].x - 6); line.setAttribute('y2', 110);
      line.setAttribute('stroke', '#16324f');
      line.setAttribute('stroke-width', '1.8');
      line.setAttribute('marker-end', 'url(#arr)');
      svg.appendChild(line);
    }
  });
  return svg;
}

function pipelineFlowchart(title = 'Decision & Risk-Scoring Pipeline') {
  let activeIdx = 2;
  const detailBox = el('div', { class: 'flow-detail', text: PIPELINE_STAGES[activeIdx].detail });
  const track = el('div', { class: 'flow-track' });

  const renderSteps = () => {
    track.replaceChildren(...PIPELINE_STAGES.map((st, idx) => el('button', {
      type: 'button',
      class: 'flow-step' + (idx === activeIdx ? ' active' : ''),
      'aria-pressed': String(idx === activeIdx),
      onclick: () => { activeIdx = idx; detailBox.textContent = st.detail; renderSteps(); }
    },
      el('div', { class: 'flow-num', text: st.num }),
      el('div', { class: 'flow-title', text: st.title }),
      el('p', { class: 'flow-brief', text: st.brief })
    )));
  };
  renderSteps();

  const expandBtn = el('button', {
    class: 'icon-btn',
    title: 'Open vector flowchart diagram',
    'aria-label': 'Open vector flowchart diagram',
    onclick: () => openModal(title, 'End-to-end transparent workflow · click Escape to close', body => {
      body.append(buildFlowchartSVG());
      body.append(el('p', { class: 'card-note', text: 'Priority score is a relative ranking among Tamil Nadu’s 37 map units; heavy-vehicle evidence is evaluated at state level.' }));
    })
  }, svgIcon(ICONS.expand, 14));

  return el('section', { class: 'card' },
    el('div', { class: 'card-head' },
      el('div', {}, el('h3', { class: 'card-title', text: title }), el('p', { class: 'card-meta', text: 'Click any stage to inspect · expand icon for vector diagram' })),
      el('div', { class: 'card-actions' }, expandBtn)
    ),
    track,
    detailBox
  );
}

// ---------- Data Table with Optional Pagination ----------
function dataTable(cols, rows, opts) {
  opts = opts || {};
  let sortKey = opts.sortKey || null;
  let dir = opts.sortDir || 1;
  let pageSize = opts.pageSize || 0;
  let pageIdx = 0;

  const table = el('table', { class: 'tbl' });
  const wrap = el('div', { class: 'table-wrap', style: opts.maxHeight ? 'max-height:' + opts.maxHeight : null }, table);
  const pager = el('div', { class: 'pager' });
  const container = el('div', {}, wrap, pageSize ? pager : null);

  const render = () => {
    const data = rows.slice();
    if (sortKey) {
      data.sort((a, b) => {
        const x = a[sortKey], y = b[sortKey];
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
          if (sortKey === c.key) dir = -dir; else { sortKey = c.key; dir = 1; }
          pageIdx = 0;
          render();
        }
      }, c.label + (sortKey === c.key ? (dir > 0 ? ' ▲' : ' ▼') : ''))))),
      el('tbody', {}, slice.length ? slice.map(r => el('tr', {
        class: (opts.onRow ? 'clickable ' : '') + (opts.selectedKey && r[opts.selectedKey.k] === opts.selectedKey.v() ? 'sel' : ''),
        onclick: opts.onRow ? () => { opts.onRow(r); render(); } : null
      }, cols.map(c => el('td', { class: c.num ? 'num' : '' },
        c.render ? c.render(r) : (c.fmt ? c.fmt(r[c.key]) : (r[c.key] == null || r[c.key] === '' ? '–' : String(r[c.key])))))))
        : [el('tr', {}, el('td', { colspan: String(cols.length), style: 'text-align:center;padding:18px;color:#64748b', text: 'No matching records.' }))])
    );

    if (pageSize) {
      const start = total ? pageIdx * pageSize + 1 : 0;
      const end = Math.min(total, (pageIdx + 1) * pageSize);
      pager.replaceChildren(
        el('span', { text: `Showing ${start}–${end} of ${total}` }),
        el('div', { class: 'pager-controls' },
          el('button', { class: 'btn', disabled: pageIdx <= 0, onclick: () => { pageIdx--; render(); }, text: 'Prev' }),
          el('span', { text: `${pageIdx + 1} / ${totalPages}` }),
          el('button', { class: 'btn', disabled: pageIdx >= totalPages - 1, onclick: () => { pageIdx++; render(); }, text: 'Next' })
        )
      );
    }
  };
  render();
  return container;
}

function select(options, value, onchange, label) {
  return el('select', { 'aria-label': label || 'filter', onchange: e => onchange(e.target.value) },
    options.map(o => el('option', { value: o.v, selected: o.v === value ? true : null }, o.t)));
}

// ---------- Leaflet Map ----------
const METRICS = {
  priority_score: { label: 'Priority score (0–100)', unit: 'relative score', period: 'engine v0.2', fmt: f1 },
  rate_per_100: { label: 'Deaths / 100 accidents', unit: 'deaths per 100 crashes', period: '2021–2023 pooled', fmt: f1 },
  mean_annual_deaths: { label: 'Mean annual deaths', unit: 'deaths / year', period: '2021–2023 mean', fmt: fInt },
  trend_recent_pct: { label: 'Recent trend (H1 25 vs 23)', unit: '% change', period: 'Jan–Jun 2025 prov.', fmt: fPct },
  hotspots_total: { label: 'Field-survey hotspots', unit: 'hotspots', period: '2023 survey', fmt: fInt }
};
const RAMP = ['#fee5d9', '#fcae91', '#fb6a4a', '#de2d26', '#a50f15'];
function breaksFor(vals) {
  const v = vals.filter(x => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return [];
  return [0.2, 0.4, 0.6, 0.8].map(q => v[Math.min(v.length - 1, Math.floor(q * v.length))]);
}
const colorFor = (val, br) => {
  if (val == null || Number.isNaN(val)) return '#e2e8f0';
  let i = 0; while (i < br.length && val > br[i]) i++;
  return RAMP[i];
};

async function makeMap(container, opt) {
  opt = opt || {};
  const [gj, layers] = await Promise.all([api('/api/map/districts'), api('/api/map/layers')]);
  const map = L.map(container, { scrollWheelZoom: false }).setView([10.85, 78.4], 7);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, attribution: '&copy; OpenStreetMap' }).addTo(map);
  onCleanup(() => { try { map.remove(); } catch (_) {} });

  let metric = opt.metric || 'priority_score', poly = null, legend = null;
  const extra = {};

  const draw = () => {
    if (poly) map.removeLayer(poly);
    if (legend) map.removeControl(legend);
    const vals = gj.features.map(f => f.properties[metric]);
    const br = opt.choropleth === false ? [] : breaksFor(vals);
    const M = METRICS[metric];
    poly = L.geoJSON(gj, {
      style: f => ({
        color: '#334155',
        weight: 1,
        fillOpacity: opt.choropleth === false ? 0.06 : 0.78,
        fillColor: opt.choropleth === false ? '#94a3b8' : colorFor(f.properties[metric], br)
      }),
      onEachFeature: (f, layer) => {
        const p = f.properties;
        const tip = p.district + (p.priority_rank ? ' · #' + p.priority_rank : '') +
          (opt.choropleth === false ? '' : ' · ' + (p[metric] == null ? 'n/a' : M.fmt(p[metric])));
        layer.bindTooltip(tip);
        if (opt.onSelect) layer.on('click', () => opt.onSelect(p.district_id));
      }
    }).addTo(map);

    if (opt.choropleth !== false) {
      legend = L.control({ position: 'bottomright' });
      legend.onAdd = () => {
        const d = el('div', { class: 'legend' }, el('strong', { text: M.label }), el('br'), el('span', { style: 'color:#64748b', text: M.period }), el('br'));
        const valid = vals.filter(x => x != null && !Number.isNaN(x));
        const lo = Math.min(...valid), hi = Math.max(...valid);
        const edges = [lo, ...br, hi];
        RAMP.forEach((c, i) => d.append(el('div', {}, el('i', { style: 'background:' + c }), M.fmt(edges[i]) + ' – ' + M.fmt(edges[i + 1]))));
        return d;
      };
      legend.addTo(map);
    }
  };
  draw();

  const bar = el('div', { class: 'map-bar' });
  if (opt.choropleth !== false) {
    bar.append(el('label', { style: 'display:inline-flex;align-items:center;gap:8px' },
      el('span', { style: 'color:#64748b;font-weight:500', text: 'Metric' }),
      select(Object.entries(METRICS).map(([k, m]) => ({ v: k, t: m.label })), metric, v => { metric = v; draw(); }, 'map metric')));
  }
  if (opt.layers !== false) {
    const lwrap = el('div', { class: 'map-layers' });
    for (const l of layers.filter(x => x.id !== 'districts')) {
      const cb = el('input', {
        type: 'checkbox',
        disabled: l.available ? null : true,
        onchange: async e => {
          if (!e.target.checked) { if (extra[l.id]) map.removeLayer(extra[l.id]); return; }
          if (!extra[l.id]) {
            const data = await api(l.url);
            extra[l.id] = L.geoJSON(data, l.type === 'line'
              ? { style: { color: '#16324f', weight: 1.2, opacity: 0.8 }, renderer: L.canvas() }
              : { pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 3, weight: 0.5, color: l.id === 'hospitals' ? '#b42318' : '#16324f', fillOpacity: 0.7, renderer: L.canvas() }) });
          }
          extra[l.id].addTo(map);
        }
      });
      lwrap.append(el('label', { class: l.available ? '' : 'disabled', title: l.available ? l.attribution : 'Run scripts/build_web_layers.py to build this layer' }, cb, l.label));
    }
    bar.append(lwrap);
  }
  container.before(bar);
  setTimeout(() => map.invalidateSize(), 60);
  return map;
}

// ---------- Pages ----------
let SELECTED = null;

async function pageOverview() {
  const o = await api('/api/overview');
  const a = Object.fromEntries(o.annual.map(x => [x.year, x]));
  const j = o.jan_jun_deaths;
  const chg = (j['2025'] / j['2024'] - 1) * 100;
  const ys = o.yearly_series;

  const root = el('div', { class: 'stack' });
  root.append(el('div', { class: 'grid-kpi' },
    kpi('Road Accidents (2023)', fInt(a[2023].accidents), 'Final state total', { accent: 'navy', source: a[2023].source }),
    kpi('Road Deaths (2023)', fInt(a[2023].deaths), f1(a[2023].deaths_per_100_accidents) + ' per 100 accidents', { accent: 'red', source: a[2023].source }),
    kpi('Road Deaths (2024)', fInt(a[2024].deaths), 'Provisional calendar year', { accent: 'amber', source: a[2024].source }),
    kpi('Deaths, Jan–Jun 2025', fInt(j['2025']), fPct(chg) + ' vs Jan–Jun 2024 (prov.)', { accent: chg > 0 ? 'red' : 'green', source: 'TN Road Accident Analysis June 2025, Table 5(A)' })
  ));

  root.append(el('div', { class: 'meta-strip' },
    el('span', { class: 'meta-strip-item' }, el('span', { class: 'k', text: '2023 Hotspots:' }), el('span', { class: 'v', text: `${fInt(o.hotspots_2023.identified)} (${fInt(o.hotspots_2023.funded)} funded)` })),
    el('span', { class: 'meta-strip-item' }, el('span', { class: 'k', text: 'NH Black Spots (2011–13):' }), el('span', { class: 'v', text: `${fInt(o.black_spots.nh_spots_2011_13)} (${fInt(o.black_spots.fatalities)} deaths)` })),
    el('span', { class: 'meta-strip-item' }, el('span', { class: 'k', text: 'NH Black Corridors (2023–25):' }), el('span', { class: 'v', text: fInt(o.black_spots.nh_black_corridors_2023_25_tamil_nadu) })),
    el('span', { class: 'meta-strip-item' }, el('span', { class: 'k', text: 'Ranked Units:' }), el('span', { class: 'v', text: '37 districts' }))
  ));

  root.append(el('div', { class: 'grid-2' },
    chartCard({
      title: 'Road Accidents & Deaths in Tamil Nadu (2012–2024)',
      units: 'Annual count',
      period: '2012–2024 (2024 provisional)',
      granularity: 'State',
      source: 'TN Road Accident Analysis June 2025, Table 8',
      height: 330
    }, () => ({
      data: [
        { x: ys.map(r => String(r.year)), y: ys.map(r => r.total_accidents), type: 'bar', name: 'Accidents', marker: { color: '#cbd5e1', line: { width: 0 } }, hovertemplate: '%{x}: %{y:,.0f} accidents<extra></extra>' },
        { x: ys.map(r => String(r.year)), y: ys.map(r => r.fatalities), type: 'scatter', mode: 'lines+markers', name: 'Deaths', yaxis: 'y2', line: { color: C.red, width: 2.2 }, marker: { size: 5.5, color: C.red }, hovertemplate: '%{x}: %{y:,.0f} deaths<extra></extra>' }
      ],
      layout: {
        margin: { l: 54, r: 54, t: 28, b: 48 },
        xaxis: { tickangle: -35, showgrid: false },
        yaxis: { title: 'Accidents' },
        yaxis2: { title: 'Deaths', overlaying: 'y', side: 'right', showgrid: false },
        legend: { orientation: 'h', x: 0, y: 1.13 }
      }
    })),
    chartCard({
      title: 'Top 10 Priority Districts',
      units: 'Relative priority score (0–100)',
      period: 'Engine v' + o.engine.version + ' · inputs 2021–2025',
      granularity: '37 map units',
      source: 'RoadRisk AI engine (derived)',
      note: 'Click any bar to inspect that district. Internal ordering has overlapping rank ranges.',
      height: 330
    }, () => {
      const t = o.top_priority_districts.slice().reverse();
      return {
        data: [{
          type: 'bar',
          orientation: 'h',
          x: t.map(r => r.priority_score),
          y: t.map(r => r.district),
          text: t.map(r => f1(r.priority_score)),
          textposition: 'outside',
          cliponaxis: false,
          marker: { color: t.map(r => r.priority_band === 'High' ? C.red : C.amber) },
          customdata: t.map(r => [r.priority_rank, r.rank_min, r.rank_max, r.district_id]),
          hovertemplate: '<b>%{y}</b><br>Score: %{x:.1f}<br>Rank #%{customdata[0]} (range %{customdata[1]}–%{customdata[2]})<extra></extra>'
        }],
        layout: {
          margin: { l: 118, r: 42, t: 12, b: 42 },
          xaxis: { title: 'Priority score (0–100)', range: [0, Math.min(105, Math.max(...t.map(r => r.priority_score)) * 1.18)] },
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
    })
  ));

  root.append(pipelineFlowchart('How RoadRisk AI Prioritises Interventions'));
  return root;
}

async function pageDistricts() {
  const list = (await api('/api/districts?limit=500')).items;
  const root = el('div', { class: 'stack' });
  const detail = el('div', { class: 'stack' });
  const mapDiv = el('div', { class: 'map', id: 'map' });

  let bandFilter = '';
  let searchQ = '';
  const tableHolder = el('div');

  const sel = async id => {
    SELECTED = id;
    detail.replaceChildren(el('div', { class: 'card loading-state', text: 'Loading district profile…' }));
    try {
      const d = await api('/api/districts/' + id);
      detail.replaceChildren(...renderDetail(d));
    } catch (e) {
      detail.replaceChildren(notice(e.message, 'err'));
    }
  };

  root.append(el('div', { class: 'grid-split' },
    card('Tamil Nadu District Risk Map', 'Click a district polygon to inspect · boundaries: Survey of India', mapDiv),
    detail
  ));

  const renderTable = () => {
    const filtered = list.filter(r =>
      (!bandFilter || r.priority_band === bandFilter) &&
      (!searchQ || r.district.toLowerCase().includes(searchQ))
    );
    const cols = [
      { key: 'priority_rank', label: '#', num: true },
      { key: 'district', label: 'District' },
      { key: 'priority_band', label: 'Band', render: r => badgeBand(r.priority_band) },
      { key: 'priority_score', label: 'Score', num: true, fmt: f1 },
      { key: 'rank_min', label: 'Range', render: r => r.rank_min + '–' + r.rank_max },
      { key: 'mean_annual_deaths', label: 'Deaths/yr', num: true, fmt: fInt },
      { key: 'rate_per_100', label: 'Deaths/100', num: true, fmt: f1 },
      { key: 'trend_recent_pct', label: 'H1 Trend', num: true, fmt: fPct },
      { key: 'confidence_level', label: 'Confidence' }
    ];
    tableHolder.replaceChildren(dataTable(cols, filtered, {
      sortKey: 'priority_rank',
      maxHeight: '430px',
      selectedKey: { k: 'district_id', v: () => SELECTED },
      onRow: r => sel(r.district_id)
    }));
  };

  const bands = ['', 'High', 'Medium', 'Lower'];
  const pills = el('div', { class: 'pill-group' });
  const renderPills = () => {
    pills.replaceChildren(...bands.map(b => el('button', {
      type: 'button',
      class: 'pill-btn' + (bandFilter === b ? ' active' : ''),
      text: b || 'All (' + list.length + ')',
      onclick: () => { bandFilter = b; renderPills(); renderTable(); }
    })));
  };
  renderPills();

  root.append(card('District Priority Ranking (37 Map Units)', 'Click any row to open its evidence profile and actions',
    el('div', { class: 'toolbar' },
      pills,
      el('input', { type: 'search', placeholder: 'Filter district…', oninput: e => { searchQ = e.target.value.trim().toLowerCase(); renderTable(); } })
    ),
    tableHolder
  ));

  renderTable();
  later(async () => { await makeMap(mapDiv, { onSelect: id => sel(id) }); });
  const initialId = SELECTED || (list[0] && list[0].district_id);
  if (initialId) later(() => sel(initialId));
  return root;
}

function renderDetail(d) {
  const s = d.summary, ev = d.evidence, out = [];
  const mini = el('div', { class: 'mini-stats' },
    el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: 'Priority Score' }), el('div', { class: 'v', text: `${f1(s.priority_score)} (rank ${s.rank_min}–${s.rank_max})` })),
    el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: 'Deaths / 100 Crashes' }), el('div', { class: 'v', text: f1(ev.deaths_per_100_accidents_pooled) })),
    el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: 'Deaths H1 2025 (prov.)' }), el('div', { class: 'v', text: fInt(d.series.jan_jun.deaths_jan_jun_2025) })),
    el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: 'No-Helmet Death Share' }), el('div', { class: 'v', text: d.helmet.share_of_deaths_pct != null ? f1(d.helmet.share_of_deaths_pct) + '%' : '–' })),
    el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: '2023 Hotspots (Funded)' }), el('div', { class: 'v', text: d.hotspots.hotspots_total != null ? `${fInt(d.hotspots.hotspots_total)} (${fInt(d.hotspots.hotspots_funded_by_RSF)})` : '–' })),
    el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: 'Road >10 km to Hospital' }), el('div', { class: 'v', text: s.access_gap_pct != null ? f1(s.access_gap_pct) + '%' : '–' }))
  );

  out.push(el('section', { class: 'card' },
    el('div', { class: 'card-head' },
      el('div', {},
        el('h3', { class: 'card-title', text: `${s.district} · Rank #${s.priority_rank} of 37` }),
        el('p', { class: 'card-meta', text: ev.severity_vs_state })
      ),
      el('div', { style: 'display:flex;gap:5px;flex-wrap:wrap' }, badgeBand(s.priority_band), badgeConf(s.confidence_level))
    ),
    el('p', { style: 'margin:0;font-size:12.5px;color:#334155', text: d.explanation }),
    mini
  ));

  const miniPlotDiv = el('div', { class: 'plot', style: 'height:175px' });
  const miniCard = el('section', { class: 'card' },
    el('div', { class: 'card-head' },
      el('div', {}, el('h3', { class: 'card-title', text: 'Annual Road Deaths' }), el('p', { class: 'card-meta', text: d.series.years[0] + '–' + d.series.years[d.series.years.length - 1] + ' · TN district table' }))
    ),
    el('div', { class: 'plot-shell' }, miniPlotDiv)
  );
  out.push(miniCard);
  renderPlot(miniPlotDiv, () => ({
    data: [{ type: 'bar', x: d.series.years.map(String), y: d.series.deaths, marker: { color: C.navy }, text: d.series.deaths.map(fInt), textposition: 'outside', cliponaxis: false }],
    layout: { margin: { l: 42, r: 12, t: 18, b: 30 }, xaxis: { showgrid: false }, yaxis: { title: 'Deaths', range: [0, Math.max(...d.series.deaths, 1) * 1.22] } }
  }), { height: 175 });

  const recsWrap = el('div', { class: 'stack', style: 'gap:8px' },
    ...d.recommendations.map(r => el('details', { class: 'rec-item' },
      el('summary', {}, el('span', { text: r.intervention }), el('span', { style: 'display:flex;gap:4px;flex-shrink:0' }, badgeEv(r.evidence_level))),
      el('div', { class: 'rec-body' },
        el('p', { text: r.evidence }),
        el('p', { class: 'rec-meta', text: 'Caveat: ' + r.caveat }),
        el('p', { class: 'rec-meta', text: 'Source: ' + r.source + ' · Confidence: ' + r.confidence })
      )
    ))
  );

  out.push(card(`Recommended Actions (${d.recommendations.length})`, 'Click any action to view evidence, caveats & source', recsWrap));

  if (d.blackspots && d.blackspots.length) {
    out.push(el('details', { class: 'rec-item' },
      el('summary', {}, el('span', { text: `Legacy NH Black Spots (${d.blackspots.length}, 2011–13 historical)` }), el('span', { class: 'badge b-neutral', text: 'Expand' })),
      el('div', { class: 'rec-body', style: 'padding-top:8px' },
        dataTable([
          { key: 'black_spot_code', label: 'Code' },
          { key: 'location_text', label: 'Location' },
          { key: 'total_fatalities_2011_13', label: 'Deaths', num: true, fmt: fInt },
          { key: 'morth_priority_tier', label: 'Tier', num: true }
        ], d.blackspots.slice(0, 30), { maxHeight: '220px' })
      )
    ));
  }
  return out;
}

async function pageBlackspots() {
  const [bs, dl, ov] = await Promise.all([api('/api/blackspots?limit=500'), api('/api/districts?limit=500'), api('/api/overview')]);
  const rows = bs.items;
  const root = el('div', { class: 'stack' });

  root.append(notice('Historical MoRTH black spots (2011–13) have no coordinates and reflect pre-split districts; they are not evidence of current black-spot status.'));

  root.append(el('div', { class: 'grid-kpi' },
    kpi('NH Black Spots Listed', fInt(rows.length), '2011–13 fatalities', { accent: 'navy', source: 'MoRTH memo, 8 Oct 2015' }),
    kpi('Recorded Fatalities', fInt(rows.reduce((a, r) => a + r.total_fatalities_2011_13, 0)), 'Across listed NH spots', { accent: 'red', source: 'MoRTH memo, 8 Oct 2015' }),
    kpi('Documented Treatments', fInt(rows.filter(r => r.evidence_level.startsWith('Documented')).length), 'Matched to 2011 police list', { accent: 'green', source: 'TN black-spot list 2011' }),
    kpi('NH Black Corridors', fInt(ov.black_spots.nh_black_corridors_2023_25_tamil_nadu), '2023–25 continuous stretches', { accent: 'amber', source: 'Lok Sabha Q.1878' })
  ));

  const byD = {};
  rows.forEach(r => { byD[r.district_2013] = (byD[r.district_2013] || 0) + r.total_fatalities_2011_13; });
  const top = Object.entries(byD).sort((a, b) => b[1] - a[1]).slice(0, 12).reverse();
  const hs = dl.items.filter(r => r.hotspots_total != null).sort((a, b) => b.hotspots_total - a.hotspots_total).slice(0, 12).reverse();

  root.append(el('div', { class: 'grid-2' },
    chartCard({
      title: 'MoRTH NH Black-Spot Fatalities by Legacy District',
      units: 'Sum of fatalities (2011–2013)',
      period: '2011–2013 historical',
      granularity: '2013 districts',
      source: 'MoRTH OM 08 Oct 2015, Annexure I',
      height: 350
    }, () => ({
      data: [{ type: 'bar', orientation: 'h', x: top.map(t => t[1]), y: top.map(t => t[0]), marker: { color: C.navy }, hovertemplate: '%{y}: %{x} fatalities<extra></extra>' }],
      layout: { margin: { l: 112, r: 22, t: 10, b: 42 }, xaxis: { title: 'Fatalities (2011–13)' }, yaxis: { showgrid: false } }
    })),
    chartCard({
      title: '2023 Field-Survey Hotspots & RSF Funding (Top 12)',
      units: 'Number of hotspots',
      period: '2023 field surveys',
      granularity: 'District',
      source: 'TN Road Accident Analysis June 2025, Table 6',
      note: 'Counts partly reflect local survey coverage.',
      height: 350
    }, () => ({
      data: [
        { type: 'bar', orientation: 'h', name: 'Funded (RSF)', x: hs.map(r => r.hotspots_funded), y: hs.map(r => r.district), marker: { color: C.green } },
        { type: 'bar', orientation: 'h', name: 'Unfunded', x: hs.map(r => r.hotspots_total - r.hotspots_funded), y: hs.map(r => r.district), marker: { color: C.redLight } }
      ],
      layout: { barmode: 'stack', margin: { l: 112, r: 18, t: 28, b: 42 }, xaxis: { title: 'Hotspots' }, yaxis: { showgrid: false }, legend: { orientation: 'h', x: 0, y: 1.12 } }
    }))
  ));

  const state = { district: '', tier: '', ev: '', q: '' };
  const holder = el('div');
  const det = el('div');

  const apply = () => {
    const f = rows.filter(r =>
      (!state.district || r.district_2013 === state.district) &&
      (!state.tier || String(r.morth_priority_tier) === state.tier) &&
      (!state.ev || r.evidence_level.startsWith(state.ev)) &&
      (!state.q || (r.location_text || '').toLowerCase().includes(state.q))
    );
    holder.replaceChildren(dataTable([
      { key: 'engine_rank', label: '#', num: true },
      { key: 'black_spot_code', label: 'Code' },
      { key: 'location_text', label: 'Location (published)' },
      { key: 'nh_no_legacy', label: 'NH' },
      { key: 'district_2013', label: '2013 District' },
      { key: 'total_fatalities_2011_13', label: 'Deaths', num: true, fmt: fInt },
      { key: 'morth_priority_tier', label: 'Tier', num: true },
      { key: 'evidence_level', label: 'Evidence', render: r => badgeEv(r.evidence_level.startsWith('Documented') ? 'Documented' : 'Location only') }
    ], f, {
      sortKey: 'engine_rank',
      pageSize: 15,
      maxHeight: '440px',
      onRow: r => det.replaceChildren(card(r.black_spot_code + ' · ' + r.location_text,
        `${r.district_2013} (2013 district)${r.current_district_ambiguous ? ' · current district split' : ''} · Confidence: ${r.confidence}`,
        el('div', { class: 'mini-stats', style: 'margin-top:0' },
          el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: 'Documented Causes' }), el('div', { style: 'font-size:12.5px;margin-top:3px', text: r.documented_causes || 'None in source' })),
          el('div', { class: 'mini-stat' }, el('div', { class: 'k', text: 'Documented Treatments' }), el('div', { style: 'font-size:12.5px;margin-top:3px', text: r.documented_treatments || 'None in source' }))
        ),
        el('p', { class: 'card-note', text: 'Suggested categories: ' + (r.category_basis || r.suggested_categories || '–') })
      ))
    }));
  };

  const dists = [...new Set(rows.map(r => r.district_2013))].sort();
  root.append(card('NH Black-Spot Register', 'Click any row to view documented causes and treatments',
    el('div', { class: 'filter-row', style: 'margin-bottom:10px' },
      select([{ v: '', t: 'All 2013 districts' }].concat(dists.map(d => ({ v: d, t: d }))), '', v => { state.district = v; apply(); }, 'district'),
      select([{ v: '', t: 'All tiers' }, ...[1, 2, 3, 4, 5].map(t => ({ v: String(t), t: 'Tier ' + t }))], '', v => { state.tier = v; apply(); }, 'tier'),
      select([{ v: '', t: 'All evidence' }, { v: 'Documented', t: 'Documented' }, { v: 'Location', t: 'Location only' }], '', v => { state.ev = v; apply(); }, 'evidence'),
      el('input', { type: 'search', placeholder: 'Search location…', oninput: e => { state.q = e.target.value.trim().toLowerCase(); apply(); } })
    ),
    holder
  ), det);
  apply();
  return root;
}

async function pageHeavy() {
  const h = await api('/api/heavy-vehicles');
  const root = el('div', { class: 'stack' });
  root.append(notice('State-level evidence only (' + h.granularity + '). District-level heavy-vehicle counts are not published.', 'info'));

  const ind = h.impacting_vehicle_indicators_2025;
  const g = (geo, k) => ind.find(r => r.geography.startsWith(geo) && r.indicator === k);
  const tk = 'deaths_where_truck_lorry_was_impacting_vehicle';
  const bk = 'deaths_where_bus_was_impacting_vehicle';
  const vk = 'share_of_truck_lorry_impact_deaths_that_were_pedestrians_cyclists_two_wheeler_riders';
  const tr23 = h.vehicle_type_2022_2023.find(r => r.vehicle_type === 'Truck / Lorry' && r.year === 2023);

  root.append(el('div', { class: 'grid-kpi' },
    kpi('Truck-Impact Death Share', f1(g('Tamil Nadu', tk).share_of_all_deaths_pct) + '%', `${fInt(g('Tamil Nadu', tk).value)} deaths · India ${f1(g('India', tk).share_of_all_deaths_pct)}%`, { accent: 'red', source: 'MoRTH 2025, Annexure 29' }),
    kpi('Bus-Impact Death Share', f1(g('Tamil Nadu', bk).share_of_all_deaths_pct) + '%', `${fInt(g('Tamil Nadu', bk).value)} deaths · India ${f1(g('India', bk).share_of_all_deaths_pct)}%`, { accent: 'amber', source: 'MoRTH 2025, Annexure 29' }),
    kpi('Vulnerable Users in Truck Deaths', f1(g('Tamil Nadu', vk).share_of_all_deaths_pct) + '%', `Pedestrians/cyclists/2W · India ${f1(g('India', vk).share_of_all_deaths_pct)}%`, { accent: 'navy', source: 'MoRTH 2025, Annexure 29' }),
    kpi('Truck / Lorry Accidents (2023)', fInt(tr23.accidents), `+${f1(tr23.accidents_change_pct_recomputed)}% vs 2022`, { accent: 'navy', source: 'TN report 2023, Table-12' })
  ));

  const vt = h.vehicle_type_2022_2023;
  const types = [...new Set(vt.filter(r => r.vehicle_type !== 'TOTAL').map(r => r.vehicle_type))];
  const at = (t, y, k) => (vt.find(r => r.vehicle_type === t && r.year === y) || {})[k];
  const r23 = vt.filter(r => r.year === 2023).slice().sort((a, b) => a.deaths_per_100_accidents - b.deaths_per_100_accidents);
  const victims = h.truck_impact_deaths_by_victim_2025.slice().sort((a, b) => a.deaths - b.deaths);
  const rt = h.road_type_jan_jun.filter(r => !/^total/i.test(r.road_type));

  root.append(el('div', { class: 'grid-2' },
    chartCard({
      title: 'Road Deaths by Vehicle Category (2022 vs 2023)',
      units: 'Annual deaths',
      period: '2022–2023',
      granularity: 'State',
      source: 'TN Road Accident Analysis 2023, Table-12',
      height: 330
    }, () => ({
      data: [2022, 2023].map((y, i) => ({
        type: 'bar', name: String(y),
        x: types.map(t => shortLabel(t, 16)),
        y: types.map(t => at(t, y, 'deaths')),
        customdata: types,
        hovertemplate: '%{customdata} (' + y + '): %{y:,.0f}<extra></extra>',
        marker: { color: i ? C.red : C.slateLight }
      })),
      layout: { barmode: 'group', margin: { l: 54, r: 12, t: 28, b: 86 }, xaxis: { tickangle: -30, showgrid: false }, yaxis: { title: 'Deaths' } }
    })),
    chartCard({
      title: 'Fatality Rate per 100 Accidents (2023)',
      units: 'Deaths per 100 accidents',
      period: '2023',
      granularity: 'State',
      source: 'TN Road Accident Analysis 2023, Table-12',
      height: 330
    }, () => ({
      data: [{
        type: 'bar', orientation: 'h',
        x: r23.map(r => r.deaths_per_100_accidents),
        y: r23.map(r => shortLabel(r.vehicle_type === 'TOTAL' ? 'All vehicles' : r.vehicle_type, 22)),
        customdata: r23.map(r => r.vehicle_type === 'TOTAL' ? 'All vehicles' : r.vehicle_type),
        hovertemplate: '%{customdata}: %{x:.1f} deaths / 100 crashes<extra></extra>',
        marker: { color: r23.map(r => r.vehicle_type === 'TOTAL' ? C.navy : C.red) }
      }],
      layout: { margin: { l: 148, r: 18, t: 10, b: 42 }, xaxis: { title: 'Deaths / 100 accidents' }, yaxis: { showgrid: false } }
    })),
    chartCard({
      title: 'Truck-Impact Deaths by Victim Group (2025)',
      units: 'People killed where truck/lorry was impacting vehicle',
      period: '2025',
      granularity: 'State',
      source: 'MoRTH Road Accidents in India 2025, Annexure 29',
      height: 320
    }, () => ({
      data: [{
        type: 'bar', orientation: 'h',
        x: victims.map(r => r.deaths),
        y: victims.map(r => shortLabel(r.victim_group, 22)),
        customdata: victims.map(r => r.victim_group),
        hovertemplate: '%{customdata}: %{x:,.0f} deaths<extra></extra>',
        marker: { color: C.navy }
      }],
      layout: { margin: { l: 148, r: 18, t: 10, b: 42 }, xaxis: { title: 'Deaths' }, yaxis: { showgrid: false } }
    })),
    chartCard({
      title: 'Road Deaths by Road Type (Jan–Jun 2024 vs 2025)',
      units: 'Six-month deaths',
      period: 'Jan–Jun 2024–2025 (prov.)',
      granularity: 'State',
      source: 'TN Road Accident Analysis June 2025, Table 15',
      height: 320
    }, () => ({
      data: [
        { type: 'bar', name: 'H1 2024', x: rt.map(r => shortLabel(r.road_type, 16)), y: rt.map(r => r.deaths_upto_jun_2024_p), customdata: rt.map(r => r.road_type), hovertemplate: '%{customdata} (H1 24): %{y:,.0f}<extra></extra>', marker: { color: C.slateLight } },
        { type: 'bar', name: 'H1 2025', x: rt.map(r => shortLabel(r.road_type, 16)), y: rt.map(r => r.deaths_upto_jun_2025_p), customdata: rt.map(r => r.road_type), hovertemplate: '%{customdata} (H1 25): %{y:,.0f}<extra></extra>', marker: { color: C.red } }
      ],
      layout: { barmode: 'group', margin: { l: 54, r: 12, t: 28, b: 80 }, xaxis: { tickangle: -25, showgrid: false }, yaxis: { title: 'Deaths' } }
    }))
  ));

  const lc = h.licence_suspensions;
  const ks = [
    ['over_speed', 'Over-speed', '#16324f'],
    ['overload_goods_carriage', 'Overloading (goods)', C.red],
    ['carrying_persons_goods_carriage', 'Persons in goods veh.', C.redLight],
    ['mobile_phone_use', 'Mobile use', C.slateMid],
    ['drunken_driving', 'Drunken driving', C.amber],
    ['red_light_jumping', 'Red-light jumping', C.slateLight]
  ];
  root.append(chartCard({
    title: 'Driving-Licence Suspensions by Violation',
    units: 'Enforcement counts (not crash outcomes)',
    period: '2017–2024; 2025 Jan–Jun only',
    granularity: 'State',
    source: 'TN Road Accident Analysis June 2025, Table 17',
    height: 320
  }, () => ({
    data: ks.map(([k, n, col]) => ({
      type: 'bar', name: n,
      x: lc.map(r => String(r.year).replace(/\s*\(.*\)/, ' (H1)')),
      y: lc.map(r => r[k]),
      marker: { color: col }
    })),
    layout: { barmode: 'stack', margin: { l: 58, r: 16, t: 32, b: 54 }, xaxis: { showgrid: false }, yaxis: { title: 'Suspensions' } }
  })));

  root.append(card('Statewide Heavy-Vehicle Programmes', 'Supported by state-level evidence',
    el('div', { class: 'grid-2' }, h.programmes.map(p => el('details', { class: 'rec-item' },
      el('summary', {}, el('span', { text: p.programme }), badgeEv(p.evidence_level)),
      el('div', { class: 'rec-body' },
        el('p', { text: p.evidence }),
        el('p', { class: 'rec-meta', text: 'Source: ' + p.source })
      )
    )))
  ));

  if (h.definitions && h.definitions.length) {
    root.append(el('details', { class: 'rec-item' },
      el('summary', {}, el('span', { text: 'Definitions & Methodological Cautions' }), el('span', { class: 'badge b-neutral', text: h.definitions.length + ' notes' })),
      el('div', { class: 'rec-body' }, el('ul', { style: 'margin:8px 0 0;padding-left:18px' }, h.definitions.map(d => el('li', { style: 'margin:4px 0', text: d }))))
    ));
  }
  return root;
}

async function pageInfra() {
  const o = await api('/api/infrastructure');
  const rows = o.district_indicators;
  const root = el('div', { class: 'stack' });

  let tab = 'visual';
  const bodyWrap = el('div', { class: 'stack' });
  const tabs = el('div', { class: 'seg-tabs' });

  const t15 = rows.slice().sort((a, b) => b.major_road_km_per_100km2 - a.major_road_km_per_100km2).slice(0, 12).reverse();
  const hh = rows.slice().sort((a, b) => b.hospitals_mapped - a.hospitals_mapped).slice(0, 12).reverse();
  const gp = rows.filter(r => r.pct_major_road_gt10km_from_hospital > 0).sort((a, b) => a.pct_major_road_gt10km_from_hospital - b.pct_major_road_gt10km_from_hospital);

  const renderTab = () => {
    tabs.replaceChildren(
      el('button', { type: 'button', class: 'seg-tab' + (tab === 'visual' ? ' active' : ''), text: 'Map & Charts', onclick: () => { tab = 'visual'; renderTab(); } }),
      el('button', { type: 'button', class: 'seg-tab' + (tab === 'table' ? ' active' : ''), text: 'District Data Table', onclick: () => { tab = 'table'; renderTab(); } })
    );

    if (tab === 'visual') {
      const mapDiv = el('div', { class: 'map', id: 'infra-map' });
      const c1 = chartCard({
        title: 'Major-Road Density (Top 12 Districts)',
        units: 'km of motorway/trunk/primary per 100 km²',
        period: 'OSM extract 2026-12-14',
        granularity: 'District',
        source: 'OpenStreetMap (derived)',
        height: 340
      }, () => ({
        data: [{ type: 'bar', orientation: 'h', x: t15.map(r => r.major_road_km_per_100km2), y: t15.map(r => r.district), marker: { color: C.navy } }],
        layout: { margin: { l: 112, r: 18, t: 10, b: 42 }, xaxis: { title: 'km / 100 km²' }, yaxis: { showgrid: false } }
      }));
      const c2 = chartCard({
        title: 'Mapped Hospitals vs Emergency-Tagged (Top 12)',
        units: 'OSM hospital features',
        period: 'OSM extract 2026-12-14',
        granularity: 'District',
        source: 'OpenStreetMap (derived)',
        note: 'Only ~3% carry an emergency tag; trauma capability is not confirmed.',
        height: 340
      }, () => ({
        data: [
          { type: 'bar', orientation: 'h', name: 'All mapped', x: hh.map(r => r.hospitals_mapped), y: hh.map(r => r.district), marker: { color: C.slateLight } },
          { type: 'bar', orientation: 'h', name: 'Emergency-tagged', x: hh.map(r => r.hospitals_emergency_tagged), y: hh.map(r => r.district), marker: { color: C.red } }
        ],
        layout: { barmode: 'group', margin: { l: 112, r: 18, t: 28, b: 42 }, xaxis: { title: 'Features' }, yaxis: { showgrid: false } }
      }));
      const c3 = chartCard({
        title: 'Major Roads >10 km from Any Mapped Hospital',
        units: '% of major-road length (districts > 0% only)',
        period: 'OSM extract 2026-12-14',
        granularity: 'District',
        source: 'OpenStreetMap (derived)',
        note: 'No major road in any district is >20 km from a mapped hospital.',
        height: 300
      }, () => ({
        data: [{ type: 'bar', orientation: 'h', x: gp.map(r => r.pct_major_road_gt10km_from_hospital), y: gp.map(r => r.district), marker: { color: C.amber } }],
        layout: { margin: { l: 120, r: 22, t: 10, b: 42 }, xaxis: { title: '% of major-road length' }, yaxis: { showgrid: false } }
      }));

      bodyWrap.replaceChildren(
        card('Tamil Nadu Infrastructure Map', 'Toggle OpenStreetMap road and hospital layers above the map', mapDiv),
        el('div', { class: 'grid-2' }, c1, c2),
        c3
      );
      const jobs = PENDING.splice(0);
      jobs.forEach(fn => { try { fn(); } catch (_) {} });
      makeMap(mapDiv, { choropleth: false });
    } else {
      const cols = [
        { key: 'district', label: 'District' },
        { key: 'major_road_km', label: 'Road km', num: true, fmt: fInt },
        { key: 'major_road_km_per_100km2', label: 'km/100km²', num: true, fmt: f1 },
        { key: 'hospitals_mapped', label: 'Hospitals', num: true, fmt: fInt },
        { key: 'hospitals_emergency_tagged', label: 'Emergency', num: true, fmt: fInt },
        { key: 'clinics_mapped', label: 'Clinics', num: true, fmt: fInt },
        { key: 'fuel_stations_mapped', label: 'Fuel', num: true, fmt: fInt },
        { key: 'rest_areas_mapped', label: 'Rest Areas', num: true, fmt: fInt },
        { key: 'parking_hgv_tagged', label: 'HGV Park', num: true, fmt: fInt },
        { key: 'pct_major_road_gt10km_from_hospital', label: '>10km Gap %', num: true, fmt: f1 }
      ];
      const nodes = [card('District Infrastructure Indicators (OSM)', 'Mapped features in OpenStreetMap — not an exhaustive census', dataTable(cols, rows, { sortKey: 'district', maxHeight: '480px' }))];
      if (o.osm_layer_counts) {
        nodes.push(card('Extracted OSM Layers', 'Validated feature counts inside Tamil Nadu',
          dataTable([
            { key: 'layer', label: 'Layer' },
            { key: 'in_tn', label: 'In Tamil Nadu', num: true, fmt: fInt },
            { key: 'all', label: 'Incl. 1km border', num: true, fmt: fInt }
          ], Object.entries(o.osm_layer_counts).map(([k, v]) => ({ layer: k, in_tn: v.features_in_tamil_nadu, all: v.features_total_extracted })))));
      }
      bodyWrap.replaceChildren(...nodes);
    }
  };

  root.append(
    el('div', { class: 'toolbar', style: 'margin-bottom:0' },
      tabs,
      el('span', { style: 'font-size:12px;color:#64748b', text: 'OSM extract · 2026-12-14 · counts reflect mapped coverage' })
    ),
    bodyWrap
  );
  later(renderTab);
  return root;
}

async function pageInterventions() {
  const o = await api('/api/interventions?limit=500');
  const rows = o.items;
  const root = el('div', { class: 'stack' });

  const st = { ev: '', cat: '', conf: '', q: '' };
  let tab = 'district';
  const ladder = el('div', { class: 'ladder-grid' });
  const content = el('div', { class: 'stack' });
  const detail = el('div');

  const counts = {
    Documented: rows.filter(r => r.evidence_level.startsWith('Documented')).length,
    Indicated: rows.filter(r => r.evidence_level.startsWith('Indicated')).length,
    Hypothesis: rows.filter(r => r.evidence_level.startsWith('Hypothesis')).length
  };
  const gradedTotal = counts.Documented + counts.Indicated + counts.Hypothesis;
  const ungradedCount = rows.length - gradedTotal;

  const renderLadder = () => {
    ladder.replaceChildren(...Object.entries(o.evidence_levels).map(([k, desc]) => el('button', {
      type: 'button',
      class: 'ladder-card' + (st.ev === k ? ' active' : ''),
      onclick: () => { st.ev = st.ev === k ? '' : k; renderLadder(); if (tab === 'district') apply(); }
    },
      el('div', { class: 'ladder-head' }, badgeEv(k), el('span', { class: 'ladder-count', text: fInt(counts[k] || 0) })),
      el('p', { class: 'ladder-desc', text: desc })
    )));
  };

  const cats = [...new Set(rows.flatMap(r => r.categories.split('; ').filter(Boolean)))].sort();
  const tableHolder = el('div');

  const apply = () => {
    const f = rows.filter(r =>
      (!st.ev || r.evidence_level.startsWith(st.ev)) &&
      (!st.cat || r.categories.includes(st.cat)) &&
      (!st.conf || r.confidence === st.conf) &&
      (!st.q || r.district.toLowerCase().includes(st.q) || r.intervention.toLowerCase().includes(st.q))
    );
    tableHolder.replaceChildren(dataTable([
      { key: 'priority_rank', label: '#', num: true },
      { key: 'district', label: 'District' },
      { key: 'intervention', label: 'Recommended Action' },
      { key: 'evidence_level', label: 'Evidence', render: r => badgeEv(r.evidence_level) },
      { key: 'confidence', label: 'Confidence' }
    ], f, {
      sortKey: 'priority_rank',
      pageSize: 15,
      maxHeight: '460px',
      onRow: r => detail.replaceChildren(card(`${r.district} · ${r.intervention}`, `Rank #${r.priority_rank} · ${r.evidence_level} · Confidence: ${r.confidence}`,
        el('p', { style: 'margin:0;font-size:13px;color:#1e293b', text: r.evidence }),
        el('p', { class: 'card-note', text: `Caveat: ${r.caveat} · Source: ${r.source}` })
      ))
    }));
  };

  const tabs = el('div', { class: 'seg-tabs' });
  const renderTab = () => {
    tabs.replaceChildren(
      el('button', { type: 'button', class: 'seg-tab' + (tab === 'district' ? ' active' : ''), text: `District Actions (${rows.length})`, onclick: () => { tab = 'district'; renderTab(); } }),
      el('button', { type: 'button', class: 'seg-tab' + (tab === 'state' ? ' active' : ''), text: `Statewide Programmes (${o.statewide_programmes.length})`, onclick: () => { tab = 'state'; renderTab(); } })
    );
    if (tab === 'district') {
      content.replaceChildren(
        card('District-Level Action Register', `${gradedTotal} evidence-graded${ungradedCount ? ` · ${ungradedCount} with no rule triggered (n/a)` : ''} · click any evidence card or row`,
          el('div', { class: 'filter-row', style: 'margin-bottom:10px' },
            select([{ v: '', t: 'All categories' }, ...cats.map(c => ({ v: c, t: c }))], st.cat, v => { st.cat = v; apply(); }, 'category'),
            select([{ v: '', t: 'All confidence' }, { v: 'High', t: 'High' }, { v: 'Medium', t: 'Medium' }, { v: 'Low', t: 'Low' }], st.conf, v => { st.conf = v; apply(); }, 'confidence'),
            el('input', { type: 'search', placeholder: 'Search district or action…', value: st.q, oninput: e => { st.q = e.target.value.trim().toLowerCase(); apply(); } })
          ),
          tableHolder
        ),
        detail
      );
      apply();
    } else {
      content.replaceChildren(card('Statewide Programmes', 'Evidence is statewide rather than district-specific',
        el('div', { class: 'grid-2' }, o.statewide_programmes.map(p => el('details', { class: 'rec-item', open: true },
          el('summary', {}, el('span', { text: p.programme }), badgeEv(p.evidence_level)),
          el('div', { class: 'rec-body' }, el('p', { text: p.evidence }), el('p', { class: 'rec-meta', text: 'Source: ' + p.source }))
        )))
      ));
    }
  };

  renderLadder();
  root.append(ladder, el('div', { class: 'toolbar', style: 'margin-bottom:0' }, tabs), content);
  renderTab();
  return root;
}

async function pageSources() {
  const [s, m, hl, ov] = await Promise.all([api('/api/sources'), api('/api/methodology'), api('/api/health'), api('/api/overview')]);
  const root = el('div', { class: 'stack' });

  root.append(pipelineFlowchart('Risk Engine v' + m.version + ' · Methodology Pipeline'));

  const dims = Object.values(m.dimensions).slice().sort((a, b) => a.weight - b.weight);
  const sens = Object.entries(ov.engine.sensitivity).map(([k, v]) => ({
    name: k.replace(/_/g, ' '),
    rho: v.spearman_vs_default,
    overlap: v.top10_overlap_with_default
  }));

  root.append(el('div', { class: 'grid-2' },
    chartCard({
      title: 'Priority Score Dimension Weights',
      units: 'Policy weight share (%)',
      period: 'Engine v' + m.version,
      granularity: m.normalisation,
      source: 'risk_config.json',
      height: 290
    }, () => ({
      data: [{
        type: 'bar', orientation: 'h',
        x: dims.map(d => d.weight * 100),
        y: dims.map(d => d.label),
        text: dims.map(d => (d.weight * 100).toFixed(0) + '%'),
        textposition: 'outside',
        cliponaxis: false,
        marker: { color: C.navy },
        customdata: dims.map(d => d.why),
        hovertemplate: '<b>%{y}</b>: %{x:.0f}%<br>%{customdata}<extra></extra>'
      }],
      layout: { margin: { l: 158, r: 40, t: 10, b: 42 }, xaxis: { title: 'Weight (%)', range: [0, 40] }, yaxis: { showgrid: false } }
    })),
    chartCard({
      title: 'Ranking Robustness Across Alternative Weightings',
      units: 'Spearman rank correlation vs default',
      period: 'Sensitivity suite',
      granularity: '37 map units',
      source: 'RoadRisk AI engine',
      height: 290
    }, () => ({
      data: [{
        type: 'bar', orientation: 'h',
        x: sens.map(r => r.rho),
        y: sens.map(r => shortLabel(r.name, 22)),
        text: sens.map(r => `${r.rho.toFixed(2)} (${r.overlap}/10)`),
        textposition: 'outside',
        cliponaxis: false,
        marker: { color: C.green },
        customdata: sens.map(r => [r.name, r.overlap]),
        hovertemplate: '<b>%{customdata[0]}</b><br>Spearman ρ: %{x:.2f}<br>Top-10 overlap: %{customdata[1]}/10<extra></extra>'
      }],
      layout: { margin: { l: 145, r: 78, t: 10, b: 42 }, xaxis: { title: 'Spearman correlation (ρ)', range: [0, 1.15] }, yaxis: { showgrid: false } }
    }))
  ));

  let tab = 'sources';
  const tabs = el('div', { class: 'seg-tabs' });
  const panel = el('div');

  const limits = [
    'Relative ranking, not a crash-probability forecast (74 district-year rows cannot beat persistence).',
    'No district population, VKT, or district-level heavy-vehicle counts available; heavy-vehicle evidence is statewide.',
    'MoRTH NH black-spot records are historical (2011–13), lack coordinates, and predate district splits.',
    '2024 and 2025 figures are provisional; 2025 covers Jan–Jun only.',
    'OpenStreetMap completeness varies; only ~3% of mapped hospitals carry an emergency tag.'
  ];

  const renderTab = () => {
    tabs.replaceChildren(
      el('button', { type: 'button', class: 'seg-tab' + (tab === 'sources' ? ' active' : ''), text: `Sources (${s.count})`, onclick: () => { tab = 'sources'; renderTab(); } }),
      el('button', { type: 'button', class: 'seg-tab' + (tab === 'limits' ? ' active' : ''), text: 'Known Limitations', onclick: () => { tab = 'limits'; renderTab(); } }),
      el('button', { type: 'button', class: 'seg-tab' + (tab === 'sys' ? ' active' : ''), text: 'System & Full Doc', onclick: () => { tab = 'sys'; renderTab(); } })
    );

    if (tab === 'sources') {
      panel.replaceChildren(card('Verified Source Registry', 'Every number in the application traces to one of these datasets',
        dataTable([
          { key: 'id', label: 'ID' },
          { key: 'category', label: 'Category' },
          { key: 'title', label: 'Dataset' },
          { key: 'publisher', label: 'Publisher' },
          { key: 'period', label: 'Period' },
          { key: 'granularity', label: 'Granularity' }
        ], s.items, { sortKey: 'id', pageSize: 12, maxHeight: '440px' })
      ));
    } else if (tab === 'limits') {
      panel.replaceChildren(card('Known Data & Model Limitations', 'Transparency guardrails for decision-makers',
        el('ul', { style: 'margin:0;padding-left:18px;font-size:13px;color:#334155' }, limits.map(t => el('li', { style: 'margin:6px 0', text: t })))
      ));
    } else {
      const nodes = [
        card('System Status', `Engine v${hl.engine_version || '?'} · ${hl.status}`,
          el('p', { style: 'margin:0;font-size:13px', text: 'Map layers built: ' + (hl.map_layers_available.join(', ') || 'none (run scripts/build_web_layers.py)') }),
          el('p', { class: 'card-note', text: hl.missing.length ? 'Missing: ' + hl.missing.join(', ') : 'All required processed data files are present.' })
        )
      ];
      if (m.document) {
        nodes.push(el('details', { class: 'rec-item', style: 'margin-top:12px' },
          el('summary', {}, el('span', { text: 'Full Methodology Document (docs/methodology.md)' }), el('span', { class: 'badge b-neutral', text: 'Read' })),
          el('div', { class: 'rec-body' }, el('pre', { style: 'white-space:pre-wrap;font-size:11.5px;font-family:var(--font-mono);margin:8px 0 0', text: m.document }))
        ));
      }
      panel.replaceChildren(...nodes);
    }
  };

  root.append(el('div', { class: 'toolbar', style: 'margin-bottom:0' }, tabs), panel);
  renderTab();
  return root;
}

// ---------- Navigation & Router ----------
const PAGES = [
  { id: 'overview', group: 'Intelligence', label: 'Overview', sub: 'Statewide road-safety trends and priority districts', icon: 'overview', fn: pageOverview },
  { id: 'districts', group: 'Intelligence', label: 'District Analysis', sub: 'Interactive risk map, district inspector and ranking', icon: 'districts', fn: pageDistricts },
  { id: 'blackspots', group: 'Intelligence', label: 'Black Spots', sub: 'Historical MoRTH NH spots and 2023 RSF field hotspots', icon: 'blackspots', fn: pageBlackspots },
  { id: 'heavy', group: 'Intelligence', label: 'Heavy Vehicles', sub: 'State-level truck/bus crash impact and enforcement', icon: 'heavy', fn: pageHeavy },
  { id: 'infra', group: 'Planning', label: 'Infrastructure', sub: 'OpenStreetMap road density and hospital access gaps', icon: 'infra', fn: pageInfra },
  { id: 'interventions', group: 'Planning', label: 'Interventions', sub: 'Evidence-graded district actions and statewide programmes', icon: 'interventions', fn: pageInterventions },
  { id: 'sources', group: 'Governance', label: 'Methodology & Sources', sub: 'Scoring pipeline, sensitivity analysis and data provenance', icon: 'sources', fn: pageSources }
];

const sidebar = document.getElementById('sidebar');
const backdrop = document.getElementById('nav-backdrop');
const toggleNav = open => {
  sidebar.classList.toggle('open', open);
  backdrop.hidden = !open;
};
document.getElementById('open-nav').addEventListener('click', () => toggleNav(true));
document.getElementById('close-nav').addEventListener('click', () => toggleNav(false));
backdrop.addEventListener('click', () => toggleNav(false));

let token = 0;
async function route() {
  const id = (location.hash || '#/overview').replace(/^#\/?/, '') || 'overview';
  const page = PAGES.find(p => p.id === id) || PAGES[0];
  const my = ++token;
  toggleNav(false);
  runCleanups();

  document.getElementById('page-title').textContent = page.label;
  document.getElementById('page-sub').textContent = page.sub;
  document.querySelectorAll('#nav .nav-item').forEach(a => a.classList.toggle('active', a.dataset.id === page.id));

  const view = document.getElementById('view');
  view.replaceChildren(el('div', { class: 'loading-state', text: 'Loading ' + page.label.toLowerCase() + '…' }));
  PENDING.length = 0;

  try {
    const node = await page.fn();
    if (my !== token) return;
    view.replaceChildren(node);
    const jobs = PENDING.splice(0);
    for (const j of jobs) { try { await j(); } catch (e) { console.error(e); } }
    window.__renderedPage = page.id;
  } catch (e) {
    if (my === token) {
      view.replaceChildren(notice('Could not load page: ' + e.message + '. Start the API with: uvicorn backend.app.main:app', 'err'));
      window.__renderedPage = 'error:' + e.message;
    }
  }
}

async function checkHealth() {
  const pill = document.getElementById('health-pill');
  try {
    const hl = await api('/api/health');
    const ok = hl.status === 'ok';
    pill.className = 'health-pill ' + (ok ? 'ok' : 'warn');
    pill.lastElementChild.textContent = ok ? 'API Connected · v' + (hl.engine_version || '0.2') : 'API Degraded';
  } catch (_) {
    pill.className = 'health-pill err';
    pill.lastElementChild.textContent = 'API Offline';
  }
}

function init() {
  const nav = document.getElementById('nav');
  let lastGroup = null;
  for (const p of PAGES) {
    if (p.group !== lastGroup) {
      nav.append(el('div', { class: 'nav-group-label', text: p.group }));
      lastGroup = p.group;
    }
    nav.append(el('a', { class: 'nav-item', href: '#/' + p.id, 'data-id': p.id }, svgIcon(ICONS[p.icon], 16), el('span', { text: p.label })));
  }
  window.addEventListener('hashchange', route);
  checkHealth();
  route();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
