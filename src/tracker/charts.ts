// Kitty Clockwork's line plot, drawn as SVG text from the numbers in ./model.ts (no chart library). A day's dot and the line to it are red
// where the value is outside the thing's minimum and maximum; the line is cut exactly where it crosses one. The ideal is a dashed
// green line, the minimum and maximum dashed red ones, and the band between them a faint green. Text and grid take the app's
// variables through .tk-t, .tk-m and .tk-g (see web/tracker.html), so light and dark both read.
import { esc } from '../shared/html.ts';
import { COLORS, dayKey, fmt, pieces, statusOf, todayNum, withUnit, type Metric, type Point } from './model.ts';

const f1 = (n: number) => Math.round(n * 10) / 10;
const W = 640, H = 300, PL = 54, PR = 78, PT = 14, PB = 34;

// a round step for the y axis (about 4 lines)
function niceStep(span: number): number {
  const raw = Math.max(span, 1e-6) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
}
const dayLabel = (n: number) => new Date(`${dayKey(n)}T00:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// `from`..`to`: the day numbers the x axis runs over.
export function trackSvg(m: Metric, points: Point[], from: number, to: number): string {
  const red = COLORS.red, green = COLORS.green, line = COLORS[m.color];
  const marks = [...points.map((p) => p.value), ...[m.min, m.ideal, m.max].filter((v): v is number => v !== null)];
  if (!marks.length) return '';
  let lo = Math.min(...marks), hi = Math.max(...marks);
  if (lo > 0 && (hi - lo) / hi > 0.5) lo = 0;   // far from zero: the axis starts at zero, close to it: it zooms in
  const pad = (hi - lo || Math.max(hi, 1)) * 0.12;
  hi += pad; lo = lo === 0 ? 0 : Math.max(0, lo - pad);
  const step = niceStep(hi - lo), bottom = Math.floor(lo / step) * step, top = Math.max(Math.ceil(hi / step) * step, bottom + step);
  const x = (n: number) => PL + (to === from ? (W - PL - PR) / 2 : ((n - from) * (W - PL - PR)) / (to - from));
  const y = (v: number) => PT + (H - PT - PB) * (1 - (v - bottom) / (top - bottom));
  const ticks: number[] = [];
  for (let v = bottom; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  const grid = ticks.map((v) => `<line class="tk-g" x1="${PL}" x2="${W - PR}" y1="${f1(y(v))}" y2="${f1(y(v))}"/><text class="tk-m" x="${PL - 6}" y="${f1(y(v))}" text-anchor="end" dominant-baseline="central">${esc(fmt(v))}</text>`).join('');

  // the band that is fine, and the lines that say where it ends
  const bandTop = m.max !== null ? m.max : top, bandBottom = m.min !== null ? m.min : bottom;
  const band = m.min !== null || m.max !== null
    ? `<rect x="${PL}" y="${f1(y(bandTop))}" width="${W - PL - PR}" height="${f1(Math.max(y(bandBottom) - y(bandTop), 0))}" fill="${green}" fill-opacity=".13"/>` : '';
  const ref = (v: number | null, color: string, label: string) => (v === null ? ''
    : `<line x1="${PL}" x2="${W - PR}" y1="${f1(y(v))}" y2="${f1(y(v))}" stroke="${color}" stroke-width="1.5" stroke-dasharray="6 4"/><text class="tk-m" x="${W - PR + 5}" y="${f1(y(v))}" dominant-baseline="central" style="fill:${color}">${label} ${esc(fmt(v))}</text>`);
  const refs = ref(m.max, red, 'max') + ref(m.min, red, 'min') + ref(m.ideal, green, 'ideal');

  const every = Math.max(1, Math.ceil((to - from + 1) / 7));
  const xs: string[] = [];
  for (let n = from; n <= to; n += every) xs.push(`<text class="tk-m" x="${f1(x(n))}" y="${H - 12}" text-anchor="middle">${esc(dayLabel(n))}</text>`);

  const today = todayNum();
  let path = '';
  for (let i = 0; i + 1 < points.length; i++) {
    for (const p of pieces(m, points[i], points[i + 1])) {
      path += `<line x1="${f1(x(p.x0))}" y1="${f1(y(p.y0))}" x2="${f1(x(p.x1))}" y2="${f1(y(p.y1))}" stroke="${p.bad ? red : line}" stroke-width="3" stroke-linecap="round"/>`;
    }
  }
  const dots = points.map((p) => {
    const st = statusOf(m, p.value, p.n === today), bad = st === 'low' || st === 'high';
    return `<circle cx="${f1(x(p.n))}" cy="${f1(y(p.value))}" r="${points.length > 60 ? 3 : 5}" fill="${bad ? red : line}" class="tk-pt"><title>${esc(dayLabel(p.n))}: ${esc(withUnit(m, p.value))}${st === 'high' ? ' (over the maximum)' : st === 'low' ? ' (under the minimum)' : ''}</title></circle>`;
  }).join('');
  return `<svg class="tk-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line plot of ${esc(m.name)} by day">${band}${grid}${xs.join('')}${refs}${path}${dots}</svg>`;
}
