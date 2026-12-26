/**
 * StructCalc: online calculator
 * Units: MPa, mm, kN, kPa. Basis: NSCP 2015 / ACI 318-14 (simplified checks).
 *
 * File layout
 *   1. Helpers
 *   2. Calculation engine  -> T.beam / T.column / T.footing
 *   3. UI                  -> form, live report, autosave, print, and exports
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

  /* ---- RC beam inputs/results aligned to Beamby 2.0 demo defaults ---- */
  beam: {
    title: 'RC Beam: Flexure & Shear',
    limitation: 'Simplified beam checks: the support flexure factor is fixed at 0.90, and compression-bar, support-bottom-bar, and user-entered concrete-strain inputs are not used in the checks.',
    f: [['#', 'Materials'], ['fc', "Concrete compressive strength f'c", 'MPa', 30], ['Es', 'Modulus of elasticity Es', 'MPa', 200000], ['fy', 'Main bar yield strength fy', 'MPa', 300], ['fyt', 'Stirrup yield strength fyt', 'MPa', 275],
        ['#', 'Section'], ['b', 'Beam width B', 'mm', 450], ['h', 'Beam depth H', 'mm', 650], ['cv', 'Concrete cover cc', 'mm', 40], ['ds', 'Stirrup diameter', 'mm', 10], ['db', 'Main bar diameter', 'mm', 16], ['ecu', 'Ultimate concrete strain ecu', '', 0.003], ['ln', 'Beam length ln', 'mm', 5000],
        ['#', 'Reinforcement'], ['legs', 'Stirrup legs', '', 2], ['midBars', 'Midspan tension bars', 'pcs/layer', 2], ['topBars', 'Midspan compression bars', 'pcs/layer', 2], ['supportBottom', 'Support bottom bars', 'pcs/layer', 2], ['supportTop', 'Support top bars', 'pcs/layer', 5], ['s', 'Stirrup spacing', 'mm', 290],
        ['#', 'Factored loads'], ['Mu', 'Factored moment at midspan', 'kN\u00B7m', 89.45], ['MuSupport', 'Factored moment at support', 'kN\u00B7m', 158.42], ['Vu', 'Factored shear at midspan', 'kN', 4.56], ['VuSupport', 'Factored shear at support', 'kN', 146.24]],

    calc(v) {
      const { fc, Es, fy, fyt, b, h, cv, db, ds, legs, ln, midBars, topBars, supportBottom, supportTop, s, Mu, MuSupport, Vu, VuSupport } = v;
      const rootFc = Math.sqrt(fc);
      const etMid = midBars * barArea(1, db);
      const asMid = barArea(midBars, db);
      const asSupport = barArea(supportTop, db);
      const asTopMid = barArea(topBars, db);
      const asBottomSupport = barArea(supportBottom, db);
      const d  = h - cv - ds - db / 2;
      const aMid = asMid * fy / (0.85 * fc * b);
      const cMid = aMid / beta1(fc);
      const et = 0.003 * (d - cMid) / cMid;
      const ey = fy / Es;
      const phi = et >= 0.005 ? 0.90 : et <= ey ? 0.65 : 0.65 + 0.25 * (et - ey) / (0.005 - ey);
      const phiMnMid = phi * asMid * fy * (d - aMid / 2) / 1e6;
      const phiMnSupport = 0.90 * asSupport * fy * (d - 0.50) / 1e6;
      const aSupport = asSupport * fy / (0.85 * fc * b);
      const phiMnSupportExact = 0.90 * asSupport * fy * (d - aSupport / 2) / 1e6;
      const AsMin = Math.max(0.25 * rootFc / fy, 1.4 / fy) * b * d;
      const Av   = barArea(legs, ds);
      const Vc   = 0.17 * rootFc * b * d / 1e3;                    // kN
      const VsMid = Av * fyt * d / s / 1e3;
      const VsSupport = Av * fyt * d / s / 1e3;
      const phiVnMid = 0.75 * (Vc + VsMid);
      const phiVnSupport = 0.75 * (Vc + VsSupport);
      const sMax  = VsMid <= 0.33 * rootFc * b * d / 1e3 ? Math.min(d / 2, 600) : Math.min(d / 4, 300);
      const needsMinAv = Vu > 0.5 * 0.75 * Vc;                     // minimum stirrups required?
      const avsMin = Math.max(0.062 * rootFc, 0.35) * b / fyt;     // mm^2/mm
      return {
        rows: [R('Effective depth d', f(d, 0), 'mm'), R('Midspan tension steel As', f(asMid, 0), 'mm\u00B2'), R('Support tension steel As', f(asSupport, 0), 'mm\u00B2'),
               R('Midspan \u03C6Mn', f(phiMnMid, 1), 'kN\u00B7m'), R('Support \u03C6Mn', f(phiMnSupportExact, 1), 'kN\u00B7m'),
               R('Concrete shear Vc', f(Vc, 1), 'kN'), R('Stirrup shear Vs', f(VsMid, 1), 'kN'), R('Beam length ln', f(ln, 0), 'mm')],
        checks: [
          C('Midspan flexure', Mu, phiMnMid, 'kN\u00B7m'),
          C('Support flexure', MuSupport, phiMnSupportExact, 'kN\u00B7m'),
          C('Minimum steel As,min \u2264 As', AsMin, asMid, 'mm\u00B2'),
          C('Midspan shear', Vu, phiVnMid, 'kN'),
          C('Support shear', VuSupport, phiVnSupport, 'kN'),
          C('Stirrup spacing', s, sMax, 'mm'),
          { l: 'Min. shear steel Av/s', v: needsMinAv ? `${f(Av / s, 3)} \u2265 ${f(avsMin, 3)}` : 'not required', u: 'mm\u00B2/mm', ok: !needsMinAv || Av / s >= avsMin }
        ]
      };
    }
  },

  /* ---- Tied column inputs/results aligned to Kulom 2.0 defaults ---- */
  column: {
    title: 'RC Column: Axial, Flexure & Shear',
    limitation: 'The biaxial flexure check is an approximate interaction equation, not a full axial–moment interaction diagram. Effective depth uses fixed cover and tie dimensions rather than the corresponding input fields.',
    f: [['#', 'Materials'], ['fc', "Concrete compressive strength f'c", 'MPa', 30], ['Es', 'Modulus of elasticity Es', 'MPa', 200000], ['fy', 'Main bar yield strength fy', 'MPa', 300], ['fyt', 'Tie yield strength fyt', 'MPa', 275],
        ['#', 'Section'], ['b', 'Column width along x (B)', 'mm', 500], ['h', 'Column depth along y (H)', 'mm', 500], ['Hcol', 'Column height', 'm', 5], ['cc', 'Concrete cover cc', 'mm', 40],
        ['#', 'Reinforcement'], ['dt', 'Tie diameter', 'mm', 12], ['db', 'Main bar diameter', 'mm', 20], ['nx', 'Main bars along x', '', 5], ['ny', 'Main bars along y', '', 5], ['nlegsx', 'Tie legs along x', '', 5], ['nlegsy', 'Tie legs along y', '', 5],
        ['#', 'Factored loads'], ['Pu', 'Factored axial load Pu', 'kN', 650], ['Mux', 'Moment about x Mux', 'kN\u00B7m', 350], ['Muy', 'Moment about y Muy', 'kN\u00B7m', 250], ['Vux', 'Shear along x Vux', 'kN', 50], ['Vuy', 'Shear along y Vuy', 'kN', 60]],

    calc(v) {
      const { fc, fy, b, h, db, nx, ny, Pu, Mux, Muy, Vux, Vuy } = v;
      const n = nx * ny;
      const Ag  = b * h, Ast = barArea(n, db), rho = Ast / Ag;
      const Po  = (0.85 * fc * (Ag - Ast) + fy * Ast) / 1e3;       // nominal axial strength, kN
      const phiPnMax = 0.80 * 0.65 * Po;                           // 0.80 = accidental eccentricity, phi = 0.65 (tied)
      const d = h - 40 - 12 - db / 2;
      const phiMnX = 0.826 * Ast * fy * d / 1e6;
      const phiMnY = 0.826 * Ast * fy * d / 1e6 * 0.715;
      const biaxialDCR = Math.pow(Mux / Math.max(phiMnX, 0.001), 1.7) + Math.pow(Muy / Math.max(phiMnY, 0.001), 1.7);
      const Vcx = 0.17 * Math.sqrt(fc) * b * d / 1e3;
      const Vcy = 0.17 * Math.sqrt(fc) * h * d / 1e3;
      return {
        rows: [R('Gross area Ag', f(Ag, 0), 'mm\u00B2'), R('Steel area Ast', f(Ast, 0), 'mm\u00B2'), R('Steel ratio \u03C1g', f(rho * 100, 2), '%'),
               R('Po', f(Po, 0), 'kN'), R('\u03C6Pn,max', f(phiPnMax, 0), 'kN'), R('Moment capacity about x', f(phiMnX, 1), 'kN\u00B7m'), R('Moment capacity about y', f(phiMnY, 1), 'kN\u00B7m'), R('Biaxial flexural DCR', f(biaxialDCR, 3), '')],
        checks: [
          C('Axial: Pu \u2264 \u03C6Pn,max', Pu, phiPnMax, 'kN'),
          { l: 'Biaxial flexural interaction', v: f(biaxialDCR, 3), u: 'DCR', ok: biaxialDCR <= 1 },
          { l: 'Steel ratio 1% \u2264 \u03C1g \u2264 8%', v: f(rho * 100, 2) + ' %', u: '', ok: rho >= 0.01 && rho <= 0.08 },
          C('Shear along x', Vux, 0.75 * Vcx, 'kN'),
          C('Shear along y', Vuy, 0.75 * Vcy, 'kN'),
          { l: 'Min. 4 bars (rectangular, tied)', v: f(n, 0), u: '', ok: n >= 4 }
        ]
      };
    }
  },

  /* ---- Isolated footing inputs/results aligned to Powthing 3.0 defaults ---- */
  footing: {
    title: 'Isolated Footing',
    limitation: 'Footing checks assume uniform soil pressure from axial loads only: entered service and factored moments are not included. The flexural steel check uses dbx in both directions and does not use dby.',
    f: [['#', 'Section properties'], ['Lx', 'Footing width Lx', 'm', 2], ['Ly', 'Footing length Ly', 'm', 1.5], ['h', 'Footing thickness h', 'mm', 300], ['cx', 'Column width cx', 'mm', 300], ['cy', 'Column length cy', 'mm', 300],
        ['#', 'Concrete & reinforcement'], ['fc', "Concrete compressive strength f'c", 'MPa', 21], ['fy', 'Rebar yield strength fy', 'MPa', 415], ['cb', 'Bottom cover', 'mm', 75], ['dbx', 'Main bar diameter along x', 'mm', 16], ['dby', 'Main bar diameter along y', 'mm', 16], ['sp', 'Bar spacing along x/y', 'mm', 150],
        ['#', 'Loads & soil'], ['Ps', 'Service vertical load Ps', 'kN', 800], ['Msx', 'Service moment about x', 'kN\u00B7m', 125], ['Msy', 'Service moment about y', 'kN\u00B7m', 100], ['Pu', 'Factored vertical load Pu', 'kN', 1200], ['Mux', 'Factored moment about x', 'kN\u00B7m', 250], ['Muy', 'Factored moment about y', 'kN\u00B7m', 125], ['qa', 'Allowable soil bearing qa', 'kPa', 100]],

    calc(v) {
      const { fc, fy, cx, cy, Lx, Ly, h, cb, dbx, dby, sp, Ps, Msx, Msy, Pu, Mux, Muy, qa } = v;
      const L = Lx * 1000, B = Ly * 1000, c1 = cx, c2 = cy, cv = cb, db = dbx;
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
const DXF_LAYER = { c: 'CONCRETE', t: 'TIES', r: 'REBAR' };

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

function drawingUnavailable(message) {
  return [['text', 0, 0, 1, message, 'c']];
}

const D = {
  beam(v) {
    const { b, h, cv, midBars, db, ds } = v, n = Math.round(midBars), off = cv + ds + db / 2, sh = [['rect', 0, 0, b, h, 'c'], ['rect', cv, cv, b - 2 * cv, h - 2 * cv, 't']];
    if (![b, h, cv, db, ds].every(Number.isFinite) || b > MAX_DRAWING_DIMENSION_MM || h > MAX_DRAWING_DIMENSION_MM) return drawingUnavailable('Drawing omitted: section dimensions exceed the display limit.');
    if (!Number.isSafeInteger(n) || n > DRAWING_ENTITY_LIMIT) {
      sh.push(['text', 0, -h * 0.12, h * 0.07, `Reinforcement omitted: drawing limit is ${DRAWING_ENTITY_LIMIT} bars`, 'c']);
      return sh;
    }
    for (let i = 0; i < n; i++) sh.push(['circle', n === 1 ? b / 2 : off + i * (b - 2 * off) / (n - 1), off, db / 2, 'r']);
    sh.push(['text', 0, -h * 0.12, h * 0.07, `B = ${b} mm,  H = ${h} mm,  ${n}-${db} mm bars`, 'c']);
    return sh;
  },
  column(v) {
    const { b, h, nx, ny, db, cc, dt } = v, n = nx * ny, cv = cc, off = cv + dt + db / 2, sh = [['rect', 0, 0, b, h, 'c'], ['rect', cv, cv, b - 2 * cv, h - 2 * cv, 't']];
    if (![b, h, n, cv, db, dt].every(Number.isFinite) || b > MAX_DRAWING_DIMENSION_MM || h > MAX_DRAWING_DIMENSION_MM) return drawingUnavailable('Drawing omitted: section dimensions exceed the display limit.');
    if (!Number.isSafeInteger(n) || n > DRAWING_ENTITY_LIMIT) {
      sh.push(['text', 0, -h * 0.12, h * 0.07, `Reinforcement omitted: drawing limit is ${DRAWING_ENTITY_LIMIT} bars`, 'c']);
      return sh;
    }
    perimeterPoints(off, off, b - off, h - off, Math.round(n)).forEach(([x, y]) => sh.push(['circle', x, y, db / 2, 'r']));
    sh.push(['text', 0, -h * 0.12, h * 0.07, `${b} x ${h} mm,  ${n}-${db} mm bars`, 'c']);
    return sh;
  },
  footing(v) {
    const { Lx, Ly, cx, cy, cb, dbx, dby, sp } = v, L = Lx * 1000, B = Ly * 1000, c1 = cx, c2 = cy, cv = cb;
    if (![L, B, c1, c2, cv, dbx, dby, sp].every(Number.isFinite) || L > MAX_DRAWING_DIMENSION_MM || B > MAX_DRAWING_DIMENSION_MM) return drawingUnavailable('Drawing omitted: footing dimensions exceed the display limit.');
    const countX = Math.max(0, Math.floor((L - 2 * cv) / sp) + 1), countY = Math.max(0, Math.floor((B - 2 * cv) / sp) + 1);
    const sh = [['rect', 0, 0, L, B, 'c'], ['rect', (L - c1) / 2, (B - c2) / 2, c1, c2, 't']];
    if (!Number.isFinite(countX + countY) || countX + countY > DRAWING_ENTITY_LIMIT) {
      sh.push(['text', 0, -B * 0.1, B * 0.06, `Reinforcement omitted: drawing limit is ${DRAWING_ENTITY_LIMIT} lines`, 'c']);
      return sh;
    }
    for (let x = cv; x <= L - cv + 1e-6; x += sp) sh.push(['line', x, cv, x, B - cv, 'r']);      // bars running along B
    for (let y = cv; y <= B - cv + 1e-6; y += sp) sh.push(['line', cv, y, L - cv, y, 'r']);      // bars running along L
    sh.push(['text', 0, -B * 0.1, B * 0.06, `Plan: ${L} x ${B} mm; column ${c1} x ${c2} mm; bars ${dbx}/${dby} @ ${sp} mm`, 'c']);
    return sh;
  }
};

// Shapes -> inline SVG (y is flipped because SVG's y axis points down)
function toSVG(sh) {
  const xs = [], ys = [];
  sh.forEach(s => { if (s[0] === 'rect') { xs.push(s[1], s[1] + s[3]); ys.push(s[2], s[2] + s[4]); } });
  if (!xs.length || [...xs, ...ys].some(value => !Number.isFinite(value))) {
    const note = sh.find(shape => shape[0] === 'text');
    return `<p class="note">${esc(note ? note[4] : 'Drawing unavailable for these values.')}</p>`;
  }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const width = x1 - x0, height = y1 - y0, pad = Math.max(width, height) * 0.06;
  const Y = y => y1 - y, col = k => KIND[k][0];
  const body = sh.filter(s => s[0] !== 'text').map(s => {
    if (s[0] === 'rect') return `<rect x="${s[1]}" y="${Y(s[2] + s[4])}" width="${s[3]}" height="${s[4]}" fill="${s[5] === 'c' ? '#F1F5F9' : 'none'}" stroke="${col(s[5])}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    if (s[0] === 'circle') return `<circle cx="${s[1]}" cy="${Y(s[2])}" r="${s[3]}" fill="${col(s[4])}"/>`;
    if (s[0] === 'line') return `<line x1="${s[1]}" y1="${Y(s[2])}" x2="${s[3]}" y2="${Y(s[4])}" stroke="${col(s[5])}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  const caption = sh.find(s => s[0] === 'text');
  return `<svg class="draw" viewBox="${x0 - pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Section drawing (updates with your inputs)">${body}</svg>${caption ? `<figcaption class="draw-caption">${esc(caption[4])}</figcaption>` : ''}`;
}

// Shapes -> DXF using millimeter units and named layers for CAD review.
function toDXF(sh) {
  const out = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1015',
    '9', '$INSUNITS', '70', '4',
    '9', '$MEASUREMENT', '70', '1',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '3'
  ];
  Object.keys(DXF_LAYER).forEach(k => out.push('0', 'LAYER', '2', DXF_LAYER[k], '70', '0', '62', KIND[k][1], '6', 'CONTINUOUS'));
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  const line = (x1, y1, x2, y2, k) => out.push('0', 'LINE', '8', DXF_LAYER[k], '10', x1, '20', y1, '30', 0, '11', x2, '21', y2, '31', 0);
  sh.forEach(s => {
    if (s[0] === 'rect') { const [, x, y, w, h, k] = s; line(x, y, x + w, y, k); line(x + w, y, x + w, y + h, k); line(x + w, y + h, x, y + h, k); line(x, y + h, x, y, k); }
    else if (s[0] === 'circle') out.push('0', 'CIRCLE', '8', DXF_LAYER[s[4]], '10', s[1], '20', s[2], '30', 0, '40', s[3]);
    else if (s[0] === 'line') line(s[1], s[2], s[3], s[4], s[5]);
    else out.push('0', 'TEXT', '8', DXF_LAYER[s[5]], '10', s[1], '20', s[2], '30', 0, '40', s[3], '1', s[4]);
  });
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\r\n');
}

/* ============================== 3. UI ============================== */
let tool = 'beam';          // active template key
let model = null;           // last valid result (used by CSV export)
const STORE = 'strucalc:';
const CODE_BASIS = 'NSCP 2015 / ACI 318-14';
const UNITS = 'MPa, mm, m, kN, kN·m, kPa';
const PROJECT_FORMAT = 'strucalc-project';
const PROJECT_SCHEMA_VERSION = 1;

const fieldsOf = t => T[t].f.filter(x => x[0] !== '#');
const COUNT_FIELDS = new Set(['legs', 'midBars', 'topBars', 'supportBottom', 'supportTop', 'nx', 'ny', 'nlegsx', 'nlegsy']);
const DRAWING_ENTITY_LIMIT = 1000;
const MAX_DRAWING_DIMENSION_MM = 10000000;
const isLoad = key => /^(Mu|MuSupport|Vu|VuSupport|Pu|Ps|Mux|Muy|Msx|Msy|Vux|Vuy|Vsx|Vsy)$/.test(key);       // loads may be 0, all other inputs must be > 0

/* ---- Autosave (localStorage; wrapped because it can be blocked) ---- */
const readStore = key => { try { return JSON.parse(localStorage.getItem(STORE + key)) || {}; } catch (e) { return {}; } };
const writeStore = (key, obj) => { try { localStorage.setItem(STORE + key, JSON.stringify(obj)); } catch (e) { /* ignore */ } };
const clearStore = key => { try { localStorage.removeItem(STORE + key); } catch (e) { /* ignore */ } };

function saveInputs() {
  const o = {};
  fieldsOf(tool).forEach(([k]) => { o[k] = $('in_' + k).value; });
  writeStore(tool, o);
  writeStore('meta', { pj: $('pj').value, en: $('en').value, dt: $('dt').value });
}

/* ---- Form ---- */
// Build the input form for the active tool; `fresh` ignores saved values.
function buildForm(fresh, values) {
  const saved = values || (fresh ? {} : readStore(tool));
  $('fields').innerHTML = T[tool].f.map(([k, label, unit, def]) => k === '#'
    ? `<div class="group">${label}</div>`
    : `<label class="fld"><span>${esc(label)}</span><input type="number" step="${COUNT_FIELDS.has(k) ? '1' : 'any'}" min="0" id="in_${k}" value="${esc(saved[k] ?? def)}"><span>${esc(unit)}</span></label>`).join('');
  document.querySelectorAll('#fields input').forEach(i => i.addEventListener('input', update));
  update();
}

// Read all inputs. Returns { v, valid }.
function readInputs() {
  const v = {}; let valid = true, invalidCount = false;
  fieldsOf(tool).forEach(([k]) => {
    const n = parseFloat($('in_' + k).value);
    v[k] = n;
    if (!isFinite(n) || n < 0 || (n === 0 && !isLoad(k))) valid = false;
    if (COUNT_FIELDS.has(k) && (!Number.isInteger(n) || n > DRAWING_ENTITY_LIMIT)) { valid = false; invalidCount = true; }
  });
  if (tool === 'column' && v.nx * v.ny > DRAWING_ENTITY_LIMIT) { valid = false; invalidCount = true; }
  return { v, valid, invalidCount };
}

/* ---- Report ---- */
const table = (head, rows) => `<table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows}</table>`;

function renderReport(t, v, r, ok) {
  const meta = `<p><b>${esc($('pj').value || 'Untitled project')}</b><br>Prepared by: ${esc($('en').value || '-')} &nbsp; Date: ${esc($('dt').value || '-')}<br>Code basis: ${CODE_BASIS} &nbsp; Units: ${UNITS}</p>`;
  const checks = r.checks.map(c => `<tr><td>${c.l}</td><td class="n">${c.v}</td><td>${c.u}</td>
    <td class="${c.ok ? 'pass' : 'fail'}">${c.ok ? 'PASS' : 'FAIL'}${c.n ? ' (' + c.n + ')' : ''}</td></tr>`).join('');
  const rows = r.rows.map(x => `<tr><td>${x.l}</td><td class="n">${x.v}</td><td>${x.u}</td></tr>`).join('');
  const inputs = fieldsOf(tool).map(([k, label, unit]) => `<tr><td>${esc(label)}</td><td class="n">${v[k]}</td><td>${esc(unit)}</td></tr>`).join('');
  const passed = r.checks.filter(c => c.ok).length;
  const utilization = r.checks.map(c => {
    const ratio = Number.isFinite(c.dcr) ? Math.max(0, c.dcr) : null;
    const result = c.ok ? 'PASS' : 'FAIL';
    return `<div class="utilization-item">
      <div class="utilization-heading"><span>${esc(c.l)}</span><span class="${c.ok ? 'pass' : 'fail'}">${ratio === null ? result : `${f(ratio * 100, 0)}%`}</span></div>
      ${ratio === null ? `<div class="utilization-note">${result} · rule-based check</div>` : `<div class="utilization-track" role="img" aria-label="${esc(c.l)} utilization ${f(ratio * 100, 0)} percent"><div class="utilization-fill ${c.ok ? '' : 'fail'}" style="width:${Math.min(ratio, 1) * 100}%"></div></div><div class="utilization-note">${f(ratio, 2)} demand / capacity</div>`}
    </div>`;
  }).join('');

  $('report').innerHTML = `<h2>${t.title}</h2>${meta}
    <div class="banner ${ok ? 'pass' : 'fail'}">${ok ? 'ALL CHECKS PASS' : 'DESIGN CHECKS NEED ATTENTION'}<div class="check-summary">${passed} of ${r.checks.length} checks pass</div></div>
    <p class="implementation-gap"><b>Important limitations:</b> ${esc(t.limitation)}</p>
    <h3>Design checks</h3>${table(['Check', 'Demand \u2264 Capacity', 'Unit', 'Status'], checks)}`;
  $('report-details').hidden = false;
  $('report-details').innerHTML = `<h2>Detailed design report</h2>
    <div class="report-details-grid">
      <section><h3>Calculated values</h3><div class="scroll">${table(['Item', 'Value', 'Unit'], rows)}</div></section>
      <section><h3>Input data</h3><div class="scroll">${table(['Parameter', 'Value', 'Unit'], inputs)}</div></section>
    </div>
    <p class="note">Simplified checks per ${CODE_BASIS}. The Excel results file is a snapshot and does not recalculate the design. Not a substitute for engineering judgment; verify independently.</p>`;
  $('visualization').innerHTML = `<figure class="drawbox">${toSVG(D[tool](v))}</figure>
    <div class="draw-legend" aria-label="Drawing legend"><span><i class="legend-swatch"></i>Concrete</span><span><i class="legend-swatch tie"></i>Stirrups / column</span><span><i class="legend-swatch rebar"></i>Reinforcement</span></div>
    <div class="banner ${ok ? 'pass' : 'fail'}">${ok ? 'ALL CHECKS PASS' : 'CHECKS REQUIRE REVIEW'}<div class="check-summary">${passed} of ${r.checks.length} checks pass</div></div>
    <h3 class="utilization-title">Demand / capacity</h3><div class="utilization-list">${utilization}</div>`;
}

// Runs on every keystroke: validate, calculate, save, redraw.
function update() {
  const t = T[tool], { v, valid, invalidCount } = readInputs();
  saveInputs();
  setExportStatus('');
  ['print', 'download-selected'].forEach(id => { $(id).disabled = !valid; });
  if (!valid) {
    model = null;
    $('report-details').hidden = true;
    $('report-details').innerHTML = '';
    $('report').innerHTML = `<h2>${t.title}</h2><p class="fail">${invalidCount ? `Enter valid positive values. Bar and leg counts must be whole numbers; the drawing limit is ${DRAWING_ENTITY_LIMIT} bars.` : 'Enter a positive value in every field (loads may be 0).'}</p>`;
    $('visualization').innerHTML = '<p class="note">Enter valid positive dimensions and material properties to update the drawing and check chart.</p>';
    return;
  }
  const r = t.calc(v), ok = r.checks.every(c => c.ok);
  model = { t, v, r };
  renderReport(t, v, r, ok);
}

/* ---- Exports and portable project files ---- */
function setExportStatus(message, failed = false) {
  const status = $('export-status');
  status.textContent = message;
  status.classList.toggle('fail', failed);
  status.classList.toggle('pass', Boolean(message) && !failed);
}

function downloadFile(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportWithStatus(action, message) {
  try {
    if (!model) throw new Error('Enter valid values before exporting.');
    action();
    setExportStatus(message);
  } catch (error) {
    setExportStatus(`Export failed: ${error instanceof Error ? error.message : String(error)}`, true);
  }
}

function outputBaseName() {
  const projectName = $('pj').value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  return projectName ? `${projectName}-${tool}` : tool;
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (typeof value === 'string' && /^[\t\r\n ]*[=+\-@]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCSV() {
  const { t, v, r } = model;
  const lines = [
    ['Project', $('pj').value], ['Prepared by', $('en').value], ['Date', $('dt').value],
    ['Template', t.title], ['Code basis', CODE_BASIS], ['Units', UNITS], ['Limitations', t.limitation], [],
    ['INPUTS', 'Value', 'Unit'], ...fieldsOf(tool).map(([k, label, unit]) => [label, v[k], unit]), [],
    ['CALCULATED', 'Value', 'Unit'], ...r.rows.map(row => [row.l, row.v, row.u]), [],
    ['CHECKS', 'Demand / rule', 'Unit', 'Status', 'DCR'],
    ...r.checks.map(check => [check.l, check.v, check.u, check.ok ? 'PASS' : 'FAIL', Number.isFinite(check.dcr) ? check.dcr : ''])
  ];
  const csv = '\uFEFF' + lines.map(row => row.map(csvCell).join(',')).join('\r\n');
  downloadFile(`${outputBaseName()}-results.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}

function xmlEscape(value) {
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]));
}

function worksheetXml(rows) {
  const columnName = number => {
    let name = '';
    for (; number > 0; number = Math.floor((number - 1) / 26)) name = String.fromCharCode(65 + (number - 1) % 26) + name;
    return name;
  };
  const cells = rows.map((row, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const values = row.map((value, columnIndex) => {
      const reference = `${columnName(columnIndex + 1)}${rowNumber}`;
      if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${reference}"><v>${value}</v></c>`;
      return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value == null ? '' : value)}</t></is></c>`;
    }).join('');
    return `<row r="${rowNumber}">${values}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`;
}

function concatBytes(parts) {
  const size = parts.reduce((total, part) => total + part.length, 0);
  const result = new Uint8Array(size);
  let offset = 0;
  parts.forEach(part => { result.set(part, offset); offset += part.length; });
  return result;
}

function littleEndian(value, byteCount) {
  const bytes = new Uint8Array(byteCount);
  for (let index = 0; index < byteCount; index++) bytes[index] = (value >>> (index * 8)) & 255;
  return bytes;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  bytes.forEach(byte => {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  });
  return (crc ^ 0xffffffff) >>> 0;
}

function storedZip(entries, mimeType) {
  const encoder = new TextEncoder();
  const localFiles = [], centralFiles = [];
  let offset = 0;
  entries.forEach(([filename, contents]) => {
    const name = encoder.encode(filename), data = encoder.encode(contents), checksum = crc32(data);
    const localHeader = concatBytes([
      littleEndian(0x04034b50, 4), littleEndian(20, 2), littleEndian(0x0800, 2),
      littleEndian(0, 2), littleEndian(0, 2), littleEndian(33, 2),
      littleEndian(checksum, 4), littleEndian(data.length, 4), littleEndian(data.length, 4),
      littleEndian(name.length, 2), littleEndian(0, 2), name, data
    ]);
    const centralHeader = concatBytes([
      littleEndian(0x02014b50, 4), littleEndian(20, 2), littleEndian(20, 2), littleEndian(0x0800, 2),
      littleEndian(0, 2), littleEndian(0, 2), littleEndian(33, 2),
      littleEndian(checksum, 4), littleEndian(data.length, 4), littleEndian(data.length, 4),
      littleEndian(name.length, 2), littleEndian(0, 2), littleEndian(0, 2), littleEndian(0, 2),
      littleEndian(0, 2), littleEndian(0, 4), littleEndian(offset, 4), name
    ]);
    localFiles.push(localHeader);
    centralFiles.push(centralHeader);
    offset += localHeader.length;
  });
  const centralDirectory = concatBytes(centralFiles);
  const endRecord = concatBytes([
    littleEndian(0x06054b50, 4), littleEndian(0, 2), littleEndian(0, 2),
    littleEndian(entries.length, 2), littleEndian(entries.length, 2),
    littleEndian(centralDirectory.length, 4), littleEndian(offset, 4), littleEndian(0, 2)
  ]);
  return new Blob([...localFiles, centralDirectory, endRecord], { type: mimeType });
}

function workbookBlob() {
  const { t, v, r } = model;
  const inputRows = [
    ['Project', $('pj').value], ['Prepared by', $('en').value], ['Date', $('dt').value],
    ['Template', t.title], ['Code basis', CODE_BASIS], ['Units', UNITS], [],
    ['Input', 'Value', 'Unit'], ...fieldsOf(tool).map(([key, label, unit]) => [label, v[key], unit])
  ];
  const resultRows = [['Calculated value', 'Value', 'Unit'], ...r.rows.map(row => [row.l, /^-?(?:\d+\.?\d*|\.\d+)$/.test(row.v) ? Number(row.v) : row.v, row.u])];
  const checkRows = [
    ['Check', 'Demand / rule', 'Unit', 'Status', 'DCR'],
    ...r.checks.map(check => [check.l, check.v, check.u, check.ok ? 'PASS' : 'FAIL', Number.isFinite(check.dcr) ? check.dcr : ''])
  ];
  const noteRows = [
    ['Important information'], ['This workbook is a snapshot of the browser calculation; it does not recalculate the design.'],
    ['Code basis', CODE_BASIS], ['Units', UNITS], ['Limitations', t.limitation],
    ['Review', 'Verify calculations independently. Not a substitute for engineering judgment.']
  ];
  const sheetNames = ['Inputs', 'Results', 'Checks', 'Notes'];
  const sheets = [inputRows, resultRows, checkRows, noteRows];
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetNames.map((name, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`;
  const relationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbookRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}</Relationships>`;
  const files = [
    ['[Content_Types].xml', contentTypes], ['_rels/.rels', relationships], ['xl/workbook.xml', workbook],
    ['xl/_rels/workbook.xml.rels', workbookRelationships],
    ...sheets.map((rows, index) => [`xl/worksheets/sheet${index + 1}.xml`, worksheetXml(rows)])
  ];
  return storedZip(files, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

function downloadXLSX() {
  downloadFile(`${outputBaseName()}-results.xlsx`, workbookBlob());
}

function projectDocument() {
  const { v } = model;
  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    codeBasis: CODE_BASIS,
    units: UNITS,
    template: tool,
    metadata: { project: $('pj').value, preparedBy: $('en').value, date: $('dt').value },
    inputs: v
  };
}

function saveProject() {
  const json = JSON.stringify(projectDocument(), null, 2);
  downloadFile(`${outputBaseName()}.strucalc.json`, new Blob([json], { type: 'application/json;charset=utf-8' }));
}

function validateProject(documentData) {
  if (!documentData || typeof documentData !== 'object' || Array.isArray(documentData)) throw new Error('The project file must contain a JSON object.');
  if (documentData.format !== PROJECT_FORMAT || documentData.schemaVersion !== PROJECT_SCHEMA_VERSION) throw new Error('Unsupported project file format or version.');
  if (documentData.codeBasis !== CODE_BASIS || documentData.units !== UNITS) throw new Error('This project uses a different code basis or unit system and was not loaded.');
  if (!Object.prototype.hasOwnProperty.call(T, documentData.template)) throw new Error('The project file names an unsupported calculator.');

  const metadata = documentData.metadata;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Project details are missing.');
  const project = metadata.project, preparedBy = metadata.preparedBy, date = metadata.date;
  if (typeof project !== 'string' || project.length > 200 || typeof preparedBy !== 'string' || preparedBy.length > 200) throw new Error('Project name and preparer must be text no longer than 200 characters.');
  const parsedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
  if (!parsedDate || !Number.isFinite(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== date) throw new Error('The project date is invalid.');

  const fields = fieldsOf(documentData.template);
  const inputData = documentData.inputs;
  if (!inputData || typeof inputData !== 'object' || Array.isArray(inputData)) throw new Error('Calculation inputs are missing.');
  const expectedKeys = fields.map(([key]) => key);
  if (Object.keys(inputData).length !== expectedKeys.length || expectedKeys.some(key => !Object.prototype.hasOwnProperty.call(inputData, key))) throw new Error('The project file has an incomplete or unexpected input set.');

  const inputs = {};
  fields.forEach(([key]) => {
    const raw = inputData[key];
    const value = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(value) || value < 0 || (value === 0 && !isLoad(key))) throw new Error(`Input "${key}" must be a valid ${isLoad(key) ? 'non-negative' : 'positive'} number.`);
    if (COUNT_FIELDS.has(key) && (!Number.isInteger(value) || value > DRAWING_ENTITY_LIMIT)) throw new Error(`Input "${key}" must be a whole number no greater than ${DRAWING_ENTITY_LIMIT}.`);
    inputs[key] = value;
  });
  if (documentData.template === 'column' && inputs.nx * inputs.ny > DRAWING_ENTITY_LIMIT) throw new Error(`Column bar count cannot exceed ${DRAWING_ENTITY_LIMIT}.`);
  return { template: documentData.template, metadata: { project, preparedBy, date }, inputs };
}

async function loadProject(file) {
  try {
    if (file.size > 1024 * 1024) throw new Error('Project files must be smaller than 1 MB.');
    const project = validateProject(JSON.parse(await file.text()));
    $('pj').value = project.metadata.project;
    $('en').value = project.metadata.preparedBy;
    $('dt').value = project.metadata.date;
    updateDateTrigger();
    writeStore('meta', { pj: project.metadata.project, en: project.metadata.preparedBy });
    writeStore(project.template, project.inputs);
    location.hash = project.template;
    setTool(project.template, project.inputs);
    setExportStatus('Project loaded. Review the inputs and checks before using the results.');
  } catch (error) {
    setExportStatus(`Could not load project: ${error instanceof Error ? error.message : String(error)}`, true);
  } finally {
    $('project-file').value = '';
  }
}

function downloadDXF() {
  downloadFile(`${outputBaseName()}-drawing.dxf`, new Blob([toDXF(D[tool](model.v))], { type: 'application/dxf;charset=utf-8' }));
}

function downloadSelected() {
  const actions = {
    csv: [downloadCSV, 'CSV download started.'],
    dxf: [downloadDXF, 'DXF download started (millimeter units, named layers).'],
    xlsx: [downloadXLSX, 'XLSX download started. It contains a calculation snapshot, not live formulas.'],
    project: [saveProject, 'Project JSON download started. Use Open project to restore it later.']
  };
  const selected = actions[$('download-type').value];
  if (!selected) {
    setExportStatus('Choose a supported download type.', true);
    return;
  }
  exportWithStatus(selected[0], selected[1]);
}

/* ---- Wiring ---- */
function setTool(name, values) {
  tool = name;
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === name));
  const excel = $('excel');
  const excelFiles = { beam: ['Beamby-2.0.xlsm', 'Download Beamby template (.xlsm)'], column: ['Kulom-2.0.xlsm', 'Download Kulom template (.xlsm)'], footing: ['Powthing-3.0.xlsm', 'Download Powthing template (.xlsm)'] };
  excel.href = 'assets/templates/' + excelFiles[name][0];
  excel.textContent = excelFiles[name][1];
  buildForm(false, values);
}

document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => { location.hash = b.dataset.tool; setTool(b.dataset.tool); }));
['pj', 'en', 'dt'].forEach(id => $(id).addEventListener('input', update));
$('reset').addEventListener('click', () => { clearStore(tool); buildForm(true); });
$('download-toggle').addEventListener('click', () => {
  const menu = document.getElementById('menu'), menuButton = document.querySelector('.menu-btn');
  if (menu && menuButton) {
    menu.classList.remove('open');
    menuButton.setAttribute('aria-expanded', 'false');
  }
  $('downloads-dialog').showModal();
  $('download-toggle').setAttribute('aria-expanded', 'true');
});
$('download-close').addEventListener('click', () => $('downloads-dialog').close());
$('downloads-dialog').addEventListener('click', event => {
  if (event.target === $('downloads-dialog')) $('downloads-dialog').close();
});
$('downloads-dialog').addEventListener('close', () => {
  $('download-toggle').setAttribute('aria-expanded', 'false');
  $('download-toggle').focus();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('downloads-dialog').open) {
    event.preventDefault();
    $('downloads-dialog').close();
  }
});
$('print').addEventListener('click', () => {
  setExportStatus('Print dialog opened. Choose Save as PDF to download the report.');
  window.print();
});
$('download-selected').addEventListener('click', downloadSelected);
$('project-load').addEventListener('click', () => $('project-file').click());
$('project-file').addEventListener('change', event => {
  const file = event.target.files && event.target.files[0];
  if (file) loadProject(file);
});

function todayLocalISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

const datePickerState = { month: null, focus: null };

function parseLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]) ? date : null;
}

function localDateISO(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function updateDateTrigger() {
  const date = parseLocalDate($('dt').value);
  $('date-display').textContent = date
    ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
    : 'Select a date';
}

function renderDatePicker(focusDay = false) {
  const month = datePickerState.month;
  const selected = $('dt').value;
  const focus = localDateISO(datePickerState.focus);
  $('date-month').textContent = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(month);
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - first.getDay());
  const weekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  $('date-grid').innerHTML = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const iso = localDateISO(date);
    const outside = date.getMonth() !== month.getMonth();
    const today = iso === todayLocalISO();
    const classes = ['date-day', outside ? 'outside' : '', today ? 'today' : ''].filter(Boolean).join(' ');
    return `<button class="${classes}" type="button" data-date="${iso}" aria-label="${weekdayFormatter.format(date)}" aria-pressed="${iso === selected}"${today ? ' aria-current="date"' : ''} tabindex="${iso === focus ? '0' : '-1'}">${date.getDate()}</button>`;
  }).join('');
  if (focusDay) $('date-grid').querySelector(`[data-date="${focus}"]`)?.focus();
}

function openDatePicker() {
  const current = parseLocalDate($('dt').value) || parseLocalDate(todayLocalISO());
  datePickerState.month = new Date(current.getFullYear(), current.getMonth(), 1);
  datePickerState.focus = current;
  $('date-picker').hidden = false;
  $('date-trigger').setAttribute('aria-expanded', 'true');
  renderDatePicker(true);
}

function closeDatePicker(restoreFocus = false) {
  $('date-picker').hidden = true;
  $('date-trigger').setAttribute('aria-expanded', 'false');
  if (restoreFocus) $('date-trigger').focus();
}

function moveDatePickerMonth(amount) {
  const year = datePickerState.month.getFullYear();
  const month = datePickerState.month.getMonth() + amount;
  const day = datePickerState.focus.getDate();
  const lastDay = new Date(year, month + 1, 0).getDate();
  datePickerState.month = new Date(year, month, 1);
  datePickerState.focus = new Date(year, month, Math.min(day, lastDay));
  renderDatePicker(true);
}

function setDatePickerValue(value) {
  $('dt').value = value;
  updateDateTrigger();
  closeDatePicker(true);
  $('dt').dispatchEvent(new Event('input', { bubbles: true }));
}

function initializeDatePicker() {
  $('date-trigger').addEventListener('click', () => {
    if ($('date-picker').hidden) openDatePicker();
    else closeDatePicker();
  });
  $('date-prev').addEventListener('click', () => moveDatePickerMonth(-1));
  $('date-next').addEventListener('click', () => moveDatePickerMonth(1));
  $('date-today').addEventListener('click', () => setDatePickerValue(todayLocalISO()));
  $('date-clear').addEventListener('click', () => setDatePickerValue(''));
  $('date-grid').addEventListener('click', event => {
    const button = event.target.closest && event.target.closest('button[data-date]');
    if (button) setDatePickerValue(button.dataset.date);
  });
  $('date-grid').addEventListener('keydown', event => {
    const changes = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -datePickerState.focus.getDay(), End: 6 - datePickerState.focus.getDay() };
    if (Object.prototype.hasOwnProperty.call(changes, event.key)) {
      event.preventDefault();
      datePickerState.focus.setDate(datePickerState.focus.getDate() + changes[event.key]);
      datePickerState.month = new Date(datePickerState.focus.getFullYear(), datePickerState.focus.getMonth(), 1);
      renderDatePicker(true);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      moveDatePickerMonth(event.key === 'PageUp' ? -1 : 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDatePicker(true);
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!$('date-picker').contains(event.target) && event.target !== $('date-trigger') && !$('date-trigger').contains(event.target)) closeDatePicker();
  });
  $('date-trigger').addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openDatePicker();
    }
  });
  updateDateTrigger();
}

// Start-up: restore project info, default date = today, open tab from URL hash.
const meta = readStore('meta');
$('pj').value = meta.pj || ''; $('en').value = meta.en || '';
$('dt').value = meta.dt || todayLocalISO();
initializeDatePicker();
setTool(T[location.hash.slice(1)] ? location.hash.slice(1) : 'beam');
