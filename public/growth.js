'use strict';
// Growth chart maths and drawing (CDC 2000, 2–20 years), from the LMS tables in growth-data.js.
// A measurement's percentile: z = ((x/M)^L − 1) / (L·S), percentile = Φ(z).
// The curve for a percentile: x = M·(1 + L·S·z)^(1/L).
(function () {
  const D = () => window.EC_GROWTH;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTH = 30.4375 * 864e5;
  const MIN_M = 24, MAX_M = 240;

  // LMS for a table ('h' height, 'w' weight, 'b' BMI), sex 'f'/'m' and age in months, interpolated between rows.
  function lms(tab, sex, m) {
    const rows = D()[tab][sex === 'm' ? 1 : 2];
    if (!(m >= rows[0][0]) || m > rows[rows.length - 1][0]) return null;
    let i = 0; while (i < rows.length - 2 && rows[i + 1][0] <= m) i++;
    const a = rows[i], b = rows[i + 1], k = Math.min(1, Math.max(0, (m - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
  }
  const valueAt = ([L, M, S], z) => (L ? M * Math.pow(1 + L * S * z, 1 / L) : M * Math.exp(S * z));
  const zOf = (x, [L, M, S]) => (L ? (Math.pow(x / M, L) - 1) / (L * S) : Math.log(x / M) / S);
  // Standard normal CDF (Abramowitz–Stegun 7.1.26), accurate to ~1e-7.
  function phi(z) {
    const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
    return z >= 0 ? (1 + e) / 2 : (1 - e) / 2;
  }
  const Z = { 3: -1.880794, 5: -1.644854, 10: -1.281552, 25: -0.674490, 50: 0, 75: 0.674490, 85: 1.036433, 90: 1.281552, 95: 1.644854, 97: 1.880794 };

  const ageMonths = (birth, at) => (at - Date.parse(birth + 'T00:00:00')) / MONTH;

  // Percentile and z-score of a value, or null outside 2–20 years.
  function assess(tab, sex, months, x) {
    const p = lms(tab, sex, months); if (!p || !(x > 0)) return null;
    const z = zOf(x, p);
    return { z, pct: phi(z) * 100 };
  }

  // Expected adult height from the parents' heights (mid-parental height, Tanner): ±8.5 cm covers most children.
  function target(sex, mother, father) {
    if (!(mother > 0 && father > 0) || !sex) return null;
    const mid = (mother + father + (sex === 'm' ? 13 : -13)) / 2;
    const p = lms('h', sex, MAX_M);
    return { mid, lo: mid - 8.5, hi: mid + 8.5, pct: phi(zOf(mid, p)) * 100 };
  }

  // Height velocity (cm/year) between the last height and one at least 4 months before it.
  function velocity(heights) {
    if (heights.length < 2) return null;
    const last = heights[heights.length - 1];
    for (let i = heights.length - 2; i >= 0; i--) {
      const dt = (last.at - heights[i].at) / (365.25 * 864e5);
      if (dt >= 1 / 3) return { v: (last.height - heights[i].height) / dt, years: dt };
    }
    return null;
  }

  // One chart: percentile curves over 2–20 years, the child's points, "now" and the target height band.
  // opts: { tab, sex, points: [{m, v, label}], unit, nowM, target, title }
  function chart(o) {
    const W = 760, H = o.tab === 'h' ? 440 : 380, PL = 42, PR = 40, PT = 14, PB = 34;
    const pcts = o.tab === 'b' ? [5, 10, 25, 50, 75, 85, 90, 95] : [5, 10, 25, 50, 75, 90, 95];
    const ages = []; for (let m = MIN_M; m <= MAX_M; m += 3) ages.push(m);
    const curve = p => ages.map(m => [m, valueAt(lms(o.tab, o.sex, m), Z[p])]);
    const curves = Object.fromEntries([3, ...pcts, 97].map(p => [p, curve(p)]));
    let lo = Math.min(...curves[3].map(c => c[1])), hi = Math.max(...curves[97].map(c => c[1]));
    for (const p of o.points) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
    if (o.target) hi = Math.max(hi, o.target.hi + 2);
    const step = o.tab === 'h' ? 10 : o.tab === 'w' ? 10 : 2;
    lo = Math.floor((lo - step * 0.3) / step) * step; hi = Math.ceil((hi + step * 0.3) / step) * step;
    const x = m => PL + (m - MIN_M) / (MAX_M - MIN_M) * (W - PL - PR);
    const y = v => PT + (hi - v) / (hi - lo) * (H - PT - PB);
    const path = pts => pts.map((c, i) => `${i ? 'L' : 'M'}${x(c[0]).toFixed(1)},${y(c[1]).toFixed(1)}`).join('');
    const band = (a, b) => `${path(curves[a])}${curves[b].slice().reverse().map(c => `L${x(c[0]).toFixed(1)},${y(c[1]).toFixed(1)}`).join('')}Z`;
    let g = '';
    for (let yr = 2; yr <= 20; yr++) g += `<line x1="${x(yr * 12)}" x2="${x(yr * 12)}" y1="${PT}" y2="${H - PB}" class="gr-grid${yr % 2 ? '' : ' b'}"/><text x="${x(yr * 12)}" y="${H - PB + 16}" text-anchor="middle">${yr}</text>`;
    for (let v = lo; v <= hi; v += step / 2) {
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      g += `<line x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}" class="gr-grid${major ? ' b' : ''}"/>${major ? `<text x="${PL - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>` : ''}`;
    }
    g += `<path d="${band(pcts[0], pcts[pcts.length - 1])}" class="gr-band"/><path d="${band(25, 75)}" class="gr-band mid"/>`;
    for (const p of pcts) {
      const end = curves[p][curves[p].length - 1];
      g += `<path d="${path(curves[p])}" class="gr-line${p === 50 ? ' p50' : p === pcts[0] || p === pcts[pcts.length - 1] ? ' edge' : ''}"/><text x="${W - PR + 4}" y="${y(end[1]) + 4}" class="gr-pl">${p}</text>`;
    }
    if (o.target) {
      const tx = x(MAX_M) - 6;
      g += `<g class="gr-target"><title>${esc(o.targetTitle || '')}</title><line x1="${tx}" x2="${tx}" y1="${y(o.target.hi)}" y2="${y(o.target.lo)}"/><line x1="${tx - 6}" x2="${tx + 6}" y1="${y(o.target.hi)}" y2="${y(o.target.hi)}"/><line x1="${tx - 6}" x2="${tx + 6}" y1="${y(o.target.lo)}" y2="${y(o.target.lo)}"/><circle cx="${tx}" cy="${y(o.target.mid)}" r="5"/></g>`;
    }
    if (o.nowM >= MIN_M && o.nowM <= MAX_M) g += `<line x1="${x(o.nowM)}" x2="${x(o.nowM)}" y1="${PT}" y2="${H - PB}" class="gr-now"/><text x="${x(o.nowM) + 4}" y="${PT + 11}" class="gr-nowt">${esc(o.nowLabel || '')}</text>`;
    const pts = o.points.filter(p => p.m >= MIN_M && p.m <= MAX_M).sort((a, b) => a.m - b.m);
    if (pts.length > 1) g += `<path d="${path(pts.map(p => [p.m, p.v]))}" class="gr-track"/>`;
    for (const p of pts) g += `<circle cx="${x(p.m).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="5" class="gr-pt"><title>${esc(p.label)}</title></circle>`;
    g += `<text x="${PL}" y="${H - 4}" class="gr-ax">${esc(o.xLabel || '')}</text><text x="${W - PR}" y="${H - 4}" text-anchor="end" class="gr-ax">${esc(o.unit)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" class="grchart" role="img" aria-label="${esc(o.title || '')}">${g}</svg>`;
  }

  window.ECG = { lms, assess, target, velocity, chart, ageMonths, MIN_M, MAX_M };
})();
