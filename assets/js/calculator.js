/**
 * Strucalc: online calculator
 * Units: MPa, mm, kN, kPa. Basis: NSCP 2015 / ACI 318-14 (simplified checks).
 *
 * File layout
 *   1. Helpers
 *   2. Calculation engine  -> T.beam / T.column / T.footing
 *   3. UI                  -> form, live report, autosave, print, CSV
 *
 * To add a template: add an entry to T with a title, a field list `f`
 * and a calc(v) function that returns { rows, checks }.
 *   field  = [key, label, unit, defaultValue]   or   ['#', 'Group heading']
 *   row    = { l: label, v: value, u: unit }                (calculated value)
 *   check  = { l, v, u, ok, n?, dcr? }                      (pass/fail check)
 */

/* ============================ 1. HELPERS ============================ */
const $ = id => document.getElementById(id);

// Escape user text before inserting it into HTML.
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Format a number with d decimals; show "-" for NaN/Infinity.
const f = (n, d = 2) => isFinite(n) ? (+n).toFixed(d) : '-';

// Calculated-value row.
const R = (l, v, u) => ({ l, v, u });

// Check row: passes when demand <= capacity. dcr = demand/capacity ratio.
const C = (l, dem, cap, u) => ({ l, v: `${f(dem)} \u2264 ${f(cap)}`, u, ok: dem <= cap, dcr: dem / cap, n: 'DCR ' + f(dem / cap) });

// Beta1: stress-block factor (ACI 318-14 Table 22.2.2.4.3).
const beta1 = fc => fc <= 28 ? 0.85 : Math.max(0.65, 0.85 - 0.05 * (fc - 28) / 7);

const barArea = (n, dia) => n * Math.PI * dia * dia / 4;   // mm^2

/* ======================= 2. CALCULATION ENGINE ======================= */
const T = {

  /* ---- Rectangular beam, singly reinforced, single layer of bars ---- */
  beam: {
    title: 'RC Beam: Flexure & Shear',
    f: [['#', 'Materials'], ['fc', "f'c", 'MPa', 28], ['fy', 'fy (main bars)', 'MPa', 420], ['fyt', 'fyt (stirrups)', 'MPa', 275],
        ['#', 'Section'], ['b', 'Width b', 'mm', 300], ['h', 'Depth h', 'mm', 500], ['cv', 'Clear cover', 'mm', 40],
        ['#', 'Reinforcement'], ['n', 'No. of tension bars', '', 4], ['db', 'Bar diameter', 'mm', 20], ['ds', 'Stirrup diameter', 'mm', 10],
        ['legs', 'Stirrup legs', '', 2], ['s', 'Stirrup spacing', 'mm', 150],
        ['#', 'Factored loads'], ['Mu', 'Mu', 'kN\u00B7m', 150], ['Vu', 'Vu', 'kN', 120]],

    calc(v) {
      const { fc, fy, fyt, b, h, cv, n, db, ds, legs, s, Mu, Vu } = v;
      const rootFc = Math.sqrt(fc);

      // Flexure: effective depth, steel area, equivalent stress block
      const d  = h - cv - ds - db / 2;
      const As = barArea(n, db);
      const a  = As * fy / (0.85 * fc * b);
      const c  = a / beta1(fc);

      // Net tensile strain decides phi (0.65 compression- to 0.90 tension-controlled)
      const et  = 0.003 * (d - c) / c;
      const ey  = fy / 200000;
      const phi = et >= 0.005 ? 0.9 : et <= ey ? 0.65 : 0.65 + 0.25 * (et - ey) / (0.005 - ey);
      const phiMn = phi * As * fy * (d - a / 2) / 1e6;            // kN-m
      const AsMin = Math.max(0.25 * rootFc / fy, 1.4 / fy) * b * d;

      // Shear: concrete + stirrup contribution, phi = 0.75
      const Av   = barArea(legs, ds);
      const Vc   = 0.17 * rootFc * b * d / 1e3;                    // kN
      const Vs   = Av * fyt * d / s / 1e3;                         // kN
      const phiVn = 0.75 * (Vc + Vs);
      const VsMax = 0.66 * rootFc * b * d / 1e3;
      const sMax  = Vs <= 0.33 * rootFc * b * d / 1e3 ? Math.min(d / 2, 600) : Math.min(d / 4, 300);
      const needsMinAv = Vu > 0.5 * 0.75 * Vc;                     // minimum stirrups required?
      const avsMin = Math.max(0.062 * rootFc, 0.35) * b / fyt;     // mm^2/mm

      return {
        rows: [R('Effective depth d', f(d, 0), 'mm'), R('Tension steel As', f(As, 0), 'mm\u00B2'), R('Stress block depth a', f(a, 1), 'mm'),
               R('Net tensile strain \u03B5t', f(et, 4), ''), R('Strength factor \u03C6 (flexure)', f(phi, 2), ''), R('\u03C6Mn', f(phiMn, 1), 'kN\u00B7m'),
               R('Vc', f(Vc, 1), 'kN'), R('Vs', f(Vs, 1), 'kN'), R('\u03C6Vn = 0.75(Vc+Vs)', f(phiVn, 1), 'kN')],
        checks: [
          C('Flexure: Mu \u2264 \u03C6Mn', Mu, phiMn, 'kN\u00B7m'),
          C('Min. steel: As,min \u2264 As', AsMin, As, 'mm\u00B2'),
          { l: 'Tension-controlled (\u03B5t \u2265 0.004)', v: f(et, 4), u: '', ok: et >= 0.004 },
          C('Shear: Vu \u2264 \u03C6Vn', Vu, phiVn, 'kN'),
          C("Vs \u2264 0.66\u221Af'c\u00B7b\u00B7d", Vs, VsMax, 'kN'),
          C('Stirrup spacing s \u2264 s,max', s, sMax, 'mm'),
          { l: 'Min. shear steel Av/s', v: needsMinAv ? `${f(Av / s, 3)} \u2265 ${f(avsMin, 3)}` : 'not required', u: 'mm\u00B2/mm', ok: !needsMinAv || Av / s >= avsMin }
        ]
      };
    }
  },

  /* ---- Tied column: axial capacity only (no P-M interaction yet) ---- */
  column: {
    title: 'RC Column: Axial Capacity (tied)',
    f: [['#', 'Materials'], ['fc', "f'c", 'MPa', 28], ['fy', 'fy', 'MPa', 420],
        ['#', 'Section'], ['b', 'Width b', 'mm', 400], ['h', 'Depth h', 'mm', 400],
        ['#', 'Reinforcement'], ['n', 'No. of bars', '', 8], ['db', 'Bar diameter', 'mm', 20],
        ['#', 'Factored load'], ['Pu', 'Pu', 'kN', 2000]],

    calc(v) {
      const { fc, fy, b, h, n, db, Pu } = v;
      const Ag  = b * h, Ast = barArea(n, db), rho = Ast / Ag;
      const Po  = (0.85 * fc * (Ag - Ast) + fy * Ast) / 1e3;       // nominal axial strength, kN
      const phiPnMax = 0.80 * 0.65 * Po;                           // 0.80 = accidental eccentricity, phi = 0.65 (tied)

      return {
        rows: [R('Gross area Ag', f(Ag, 0), 'mm\u00B2'), R('Steel area Ast', f(Ast, 0), 'mm\u00B2'), R('Steel ratio \u03C1g', f(rho * 100, 2), '%'),
               R('Po', f(Po, 0), 'kN'), R('\u03C6Pn,max = 0.80\u00B70.65\u00B7Po', f(phiPnMax, 0), 'kN')],
        checks: [
          C('Axial: Pu \u2264 \u03C6Pn,max', Pu, phiPnMax, 'kN'),
          { l: 'Steel ratio 1% \u2264 \u03C1g \u2264 8%', v: f(rho * 100, 2) + ' %', u: '', ok: rho >= 0.01 && rho <= 0.08 },
          { l: 'Min. 4 bars (rectangular, tied)', v: f(n, 0), u: '', ok: n >= 4 }
        ]
      };
    }
  },

  /* ---- Isolated footing, concentric load, same bars both ways ---- */
  footing: {
    title: 'Isolated Footing',
    f: [['#', 'Materials'], ['fc', "f'c", 'MPa', 28], ['fy', 'fy', 'MPa', 420],
        ['#', 'Geometry'], ['c1', 'Column c1 (along L)', 'mm', 400], ['c2', 'Column c2 (along B)', 'mm', 400],
        ['L', 'Footing length L', 'mm', 2000], ['B', 'Footing width B', 'mm', 2000], ['h', 'Thickness h', 'mm', 500],
        ['cv', 'Clear cover', 'mm', 75], ['db', 'Bar diameter (both ways)', 'mm', 16], ['sp', 'Bar spacing', 'mm', 150],
        ['#', 'Loads & soil'], ['Ps', 'Service load Ps', 'kN', 800], ['Pu', 'Factored load Pu', 'kN', 1100], ['qa', 'Net allowable bearing qa', 'kPa', 200]],

    calc(v) {
      const { fc, fy, c1, c2, L, B, h, cv, db, sp, Ps, Pu, qa } = v;
      const rootFc = Math.sqrt(fc);
      const area = L * B / 1e6;                                    // m^2
      const qs = Ps / area, qu = Pu / area;                        // service / factored pressure, kPa
      const d = h - cv - db;                                       // conservative effective depth

      // Two-way (punching) shear at d/2 from the column face (ACI 22.6.5.2)
      const bo   = 2 * (c1 + d + c2 + d);
      const beta = Math.max(c1, c2) / Math.min(c1, c2);
      const vc   = Math.min(0.33, 0.17 * (1 + 2 / beta), 0.083 * (40 * d / bo + 2)) * rootFc;   // MPa, alpha_s = 40 (interior)
      const VuPunch  = Pu - qu * (c1 + d) * (c2 + d) / 1e6;
      const phiVcPunch = 0.75 * vc * bo * d / 1e3;

      const rows = [R('Effective depth d', f(d, 0), 'mm'), R('Bearing pressure qs', f(qs, 1), 'kPa'), R('Factored pressure qu', f(qu, 1), 'kPa'),
                    R('Critical perimeter bo', f(bo, 0), 'mm'), R('\u03C6Vc (punching)', f(phiVcPunch, 0), 'kN')];
      const checks = [C('Bearing: qs \u2264 qa', qs, qa, 'kPa'), C('Punching: Vu \u2264 \u03C6Vc', VuPunch, phiVcPunch, 'kN')];

      // One-way shear and flexure for each direction (cantilever beyond the column face)
      [['along L', L, c1, B], ['along B', B, c2, L]].forEach(([name, len, col, width]) => {
        const lm = (len - col) / 2 / 1e3, wm = width / 1e3;        // cantilever length and strip width, m
        const Vu1 = Math.max(0, qu * wm * (lm - d / 1e3));         // shear at d from the face
        const phiVc1 = 0.75 * 0.17 * rootFc * width * d / 1e3;
        const Mu = qu * wm * lm * lm / 2;                          // kN-m at the column face
        const Ru = Mu * 1e6 / (0.9 * width * d * d);               // MPa
        const root = 1 - 2 * Ru / (0.85 * fc);                     // < 0 means section too small
        const rho = root >= 0 ? 0.85 * fc / fy * (1 - Math.sqrt(root)) : NaN;
        const AsReq = Math.max(rho * width * d, 0.0018 * width * h);   // flexure vs. shrinkage minimum
        const AsProv = width / sp * barArea(1, db);

        rows.push(R(`Mu ${name}`, f(Mu, 1), 'kN\u00B7m'), R(`As required ${name}`, f(AsReq, 0), 'mm\u00B2'), R(`As provided ${name}`, f(AsProv, 0), 'mm\u00B2'));
        checks.push(C(`One-way shear ${name}`, Vu1, phiVc1, 'kN'),
          root >= 0 ? C(`Flexure steel ${name}: As,req \u2264 As,prov`, AsReq, AsProv, 'mm\u00B2')
                    : { l: `Flexure ${name}`, v: 'Section too small', u: '', ok: false });
      });
      return { rows, checks };
    }
  }
};

/* ===================== 2b. DRAWINGS (live SVG + DXF) =====================
 * Each tool returns a list of shapes in mm (x right, y up). The SAME list feeds
 *   - the on-screen SVG (updates whenever an input changes), and
 *   - the DXF file that AutoCAD opens (DXF export).
 * shape = ['rect',x,y,w,h,kind] | ['circle',x,y,r,kind] | ['line',x1,y1,x2,y2,kind] | ['text',x,y,height,string,kind]
 * kind: c = concrete outline, t = ties/stirrups, r = rebar.   [svgColor, AutoCAD color index] */
const KIND = { c: ['#0F172A', 7], t: ['#2563EB', 5], r: ['#DC2626', 1] };

// n points spaced evenly around a rectangle perimeter (used for column bars)
function perimeterPoints(x0, y0, x1, y1, n) {
  const w = x1 - x0, h = y1 - y0, per = 2 * (w + h), pts = [];
  for (let i = 0; i < n; i++) {
    let t = i / n * per;
    if (t < w) pts.push([x0 + t, y0]);
    else if ((t -= w) < h) pts.push([x1, y0 + t]);
    else if ((t -= h) < w) pts.push([x1 - t, y1]);
    else pts.push([x0, y1 - (t - w)]);
  }
  return pts;
}

const D = {
  beam(v) {
    const { b, h, cv, n, db, ds } = v, off = cv + ds + db / 2, sh = [['rect', 0, 0, b, h, 'c'], ['rect', cv, cv, b - 2 * cv, h - 2 * cv, 't']];
    for (let i = 0; i < n; i++) sh.push(['circle', n === 1 ? b / 2 : off + i * (b - 2 * off) / (n - 1), off, db / 2, 'r']);
    sh.push(['text', 0, -h * 0.12, h * 0.07, `b = ${b} mm,  h = ${h} mm,  ${n}-${db} mm bars`, 'c']);
    return sh;
  },
  column(v) {
    // Column inputs have no cover field, so the drawing assumes 40 mm cover and 10 mm ties.
    const { b, h, n, db } = v, cv = 40, off = cv + 10 + db / 2, sh = [['rect', 0, 0, b, h, 'c'], ['rect', cv, cv, b - 2 * cv, h - 2 * cv, 't']];
    perimeterPoints(off, off, b - off, h - off, Math.round(n)).forEach(([x, y]) => sh.push(['circle', x, y, db / 2, 'r']));
    sh.push(['text', 0, -h * 0.12, h * 0.07, `${b} x ${h} mm,  ${n}-${db} mm bars`, 'c']);
    return sh;
  },
  footing(v) {
    const { L, B, c1, c2, sp, cv } = v, sh = [['rect', 0, 0, L, B, 'c'], ['rect', (L - c1) / 2, (B - c2) / 2, c1, c2, 't']];
    for (let x = cv; x <= L - cv + 1e-6; x += sp) sh.push(['line', x, cv, x, B - cv, 'r']);      // bars running along B
    for (let y = cv; y <= B - cv + 1e-6; y += sp) sh.push(['line', cv, y, L - cv, y, 'r']);      // bars running along L
    sh.push(['text', 0, -B * 0.1, B * 0.06, `Plan: ${L} x ${B} mm footing, column ${c1} x ${c2} mm`, 'c']);
    return sh;
  }
};

// Shapes -> inline SVG (y is flipped because SVG's y axis points down)
function toSVG(sh) {
  const xs = [], ys = [];
  sh.forEach(s => { if (s[0] === 'rect') { xs.push(s[1], s[1] + s[3]); ys.push(s[2], s[2] + s[4]); } });
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - (y1m(ys)), y1 = Math.max(...ys), pad = (x1 - x0) * 0.06;
  function y1m(a) { return (Math.max(...a) - Math.min(...a)) * 0.2; }        // room for the caption under the shape
  const Y = y => y1 - y, col = k => KIND[k][0];
  const body = sh.map(s => {
    if (s[0] === 'rect') return `<rect x="${s[1]}" y="${Y(s[2] + s[4])}" width="${s[3]}" height="${s[4]}" fill="${s[5] === 'c' ? '#F1F5F9' : 'none'}" stroke="${col(s[5])}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    if (s[0] === 'circle') return `<circle cx="${s[1]}" cy="${Y(s[2])}" r="${s[3]}" fill="${col(s[4])}"/>`;
    if (s[0] === 'line') return `<line x1="${s[1]}" y1="${Y(s[2])}" x2="${s[3]}" y2="${Y(s[4])}" stroke="${col(s[5])}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
    return `<text x="${s[1]}" y="${Y(s[2])}" font-size="${s[3]}" font-family="monospace" fill="${col(s[5])}">${esc(s[4])}</text>`;
  }).join('');
  return `<svg class="draw" viewBox="${x0 - pad} ${0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" role="img" aria-label="Section drawing (updates with your inputs)">${body}</svg>`;
}

// Shapes -> ASCII DXF (LINE / CIRCLE / TEXT only, opens in AutoCAD, BricsCAD, LibreCAD)
function toDXF(sh) {
  const out = ['0', 'SECTION', '2', 'ENTITIES'], c = k => KIND[k][1];
  const line = (x1, y1, x2, y2, k) => out.push('0', 'LINE', '8', '0', '62', c(k), '10', x1, '20', y1, '30', 0, '11', x2, '21', y2, '31', 0);
  sh.forEach(s => {
    if (s[0] === 'rect') { const [, x, y, w, h, k] = s; line(x, y, x + w, y, k); line(x + w, y, x + w, y + h, k); line(x + w, y + h, x, y + h, k); line(x, y + h, x, y, k); }
    else if (s[0] === 'circle') out.push('0', 'CIRCLE', '8', '0', '62', c(s[4]), '10', s[1], '20', s[2], '30', 0, '40', s[3]);
    else if (s[0] === 'line') line(s[1], s[2], s[3], s[4], s[5]);
    else out.push('0', 'TEXT', '8', '0', '62', c(s[5]), '10', s[1], '20', s[2], '30', 0, '40', s[3], '1', s[4]);
  });
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\r\n');
}

/* ============================== 3. UI ============================== */
let tool = 'beam';          // active template key
let model = null;           // last valid result (used by CSV export)
const STORE = 'strucalc:';

const fieldsOf = t => T[t].f.filter(x => x[0] !== '#');
const isLoad = key => /^(Mu|Vu|Pu|Ps)$/.test(key);       // loads may be 0, all other inputs must be > 0

/* ---- Autosave (localStorage; wrapped because it can be blocked) ---- */
const readStore = key => { try { return JSON.parse(localStorage.getItem(STORE + key)) || {}; } catch (e) { return {}; } };
const writeStore = (key, obj) => { try { localStorage.setItem(STORE + key, JSON.stringify(obj)); } catch (e) { /* ignore */ } };
const clearStore = key => { try { localStorage.removeItem(STORE + key); } catch (e) { /* ignore */ } };

function saveInputs() {
  const o = {};
  fieldsOf(tool).forEach(([k]) => { o[k] = $('in_' + k).value; });
  writeStore(tool, o);
  writeStore('meta', { pj: $('pj').value, en: $('en').value });
}

/* ---- Form ---- */
// Build the input form for the active tool; `fresh` ignores saved values.
function buildForm(fresh) {
  const saved = fresh ? {} : readStore(tool);
  $('fields').innerHTML = T[tool].f.map(([k, label, unit, def]) => k === '#'
    ? `<div class="group">${label}</div>`
    : `<label class="fld"><span>${esc(label)}</span><input type="number" step="any" min="0" id="in_${k}" value="${esc(saved[k] ?? def)}"><span>${esc(unit)}</span></label>`).join('');
  document.querySelectorAll('#fields input').forEach(i => i.addEventListener('input', update));
  update();
}

// Read all inputs. Returns { v, valid }.
function readInputs() {
  const v = {}; let valid = true;
  fieldsOf(tool).forEach(([k]) => {
    const n = parseFloat($('in_' + k).value);
    v[k] = n;
    if (!isFinite(n) || n < 0 || (n === 0 && !isLoad(k))) valid = false;
  });
  return { v, valid };
}

/* ---- Report ---- */
const table = (head, rows) => `<table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows}</table>`;

// Small utilization bar: full width = DCR of 1.0 (capacity reached).
const bar = c => c.dcr === undefined ? '' : `<span class="bar ${c.ok ? '' : 'fail'}" title="Utilization"><i style="width:${Math.min(c.dcr, 1) * 100}%"></i></span>`;

function renderReport(t, v, r, ok) {
  const meta = `<p><b>${esc($('pj').value || 'Untitled project')}</b><br>Prepared by: ${esc($('en').value || '-')} &nbsp; Date: ${esc($('dt').value || '-')}</p>`;
  const checks = r.checks.map(c => `<tr><td>${c.l}</td><td class="n">${c.v}</td><td>${c.u}</td>
    <td class="${c.ok ? 'pass' : 'fail'}">${c.ok ? 'OK' : 'NG'}${c.n ? ' (' + c.n + ')' : ''}${bar(c)}</td></tr>`).join('');
  const rows = r.rows.map(x => `<tr><td>${x.l}</td><td class="n">${x.v}</td><td>${x.u}</td></tr>`).join('');
  const inputs = fieldsOf(tool).map(([k, label, unit]) => `<tr><td>${esc(label)}</td><td class="n">${v[k]}</td><td>${esc(unit)}</td></tr>`).join('');

  $('report').innerHTML = `<h2>${t.title}</h2>${meta}
    <div class="drawbox">${toSVG(D[tool](v))}</div>
    <div class="banner ${ok ? 'pass' : 'fail'}">${ok ? 'ALL CHECKS PASS' : 'ONE OR MORE CHECKS FAIL'}</div>
    <h3>Design checks</h3>${table(['Check', 'Demand \u2264 Capacity', 'Unit', 'Status'], checks)}
    <h3>Calculated values</h3>${table(['Item', 'Value', 'Unit'], rows)}
    <h3>Input data</h3>${table(['Parameter', 'Value', 'Unit'], inputs)}
    <p class="note">Simplified rectangular-section checks per NSCP 2015 / ACI 318-14. Not a substitute for engineering judgment; verify independently.</p>`;
}

// Runs on every keystroke: validate, calculate, save, redraw.
function update() {
  const t = T[tool], { v, valid } = readInputs();
  saveInputs();
  if (!valid) {
    model = null;
    $('report').innerHTML = `<h2>${t.title}</h2><p class="fail">Enter a positive value in every field (loads may be 0).</p>`;
    return;
  }
  const r = t.calc(v), ok = r.checks.every(c => c.ok);
  model = { t, v, r };
  renderReport(t, v, r, ok);
}

/* ---- CSV export (opens in Excel) ---- */
function downloadCSV() {
  if (!model) return;
  const { t, v, r } = model, q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const lines = [
    ['Project', $('pj').value], ['Prepared by', $('en').value], ['Date', $('dt').value], ['Template', t.title], [],
    ['INPUTS', 'Value', 'Unit'], ...fieldsOf(tool).map(([k, l, u]) => [l, v[k], u]), [],
    ['CALCULATED', 'Value', 'Unit'], ...r.rows.map(x => [x.l, x.v, x.u]), [],
    ['CHECKS', 'Demand <= Capacity', 'Unit', 'Status'], ...r.checks.map(x => [x.l, x.v, x.u, x.ok ? 'OK' : 'NG'])
  ];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.map(l => l.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `${tool}-calculation.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---- DXF export: the live drawing as a CAD file ---- */
function downloadDXF() {
  if (!model) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toDXF(D[tool](model.v))], { type: 'application/dxf' }));
  a.download = `${tool}-drawing.dxf`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---- Wiring ---- */
function setTool(name) {
  tool = name;
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === name));
  buildForm(false);
}

document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => { location.hash = b.dataset.tool; setTool(b.dataset.tool); }));
['pj', 'en', 'dt'].forEach(id => $(id).addEventListener('input', update));
$('reset').addEventListener('click', () => { clearStore(tool); buildForm(true); });
$('print').addEventListener('click', () => window.print());
$('csv').addEventListener('click', downloadCSV);
$('dxf').addEventListener('click', downloadDXF);

// Start-up: restore project info, default date = today, open tab from URL hash.
const meta = readStore('meta');
$('pj').value = meta.pj || ''; $('en').value = meta.en || '';
$('dt').value = new Date().toISOString().slice(0, 10);
setTool(T[location.hash.slice(1)] ? location.hash.slice(1) : 'beam');
