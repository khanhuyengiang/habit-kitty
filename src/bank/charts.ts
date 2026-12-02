// Kitty Bank's charts, drawn as SVG text from the numbers in ./model.ts (no chart library). Colours come from the types and categories;
// text, grid lines and the page behind take the app's own variables through the classes .bk-t, .bk-m and .bk-g (see web/bank.html),
// so light and dark both read.
import { esc } from '../shared/html.ts';
import { LAYER_LABEL, colorOf, money, moneyShort, monthLabel, type Flow, type MonthRow, type Slice } from './model.ts';

const f1 = (n: number) => Math.round(n * 10) / 10;

// ---- Sankey ----
const SW = 1000, NODE_W = 12, LABEL_W = 178, SLOT_MIN = 17, GAP = 5;
// One column for each of the layers the flow has (see flow in ./model.ts): as few as one, as many as five.
export function sankeySvg(flow: Flow, cur: string): string {
  const { nodes, links, layers } = flow, COLS = layers.length;
  if (!nodes.length || !COLS) return '';
  const cols: typeof nodes[] = Array.from({ length: COLS }, () => []);
  for (const n of nodes) cols[n.col].push(n);
  for (const c of cols) c.sort((a, b) => b.value - a.value);
  const biggest = Math.max(...cols.map((c) => c.reduce((s, n) => s + n.value, 0)));
  const most = Math.max(...cols.map((c) => c.length));
  const H = Math.max(400, most * (SLOT_MIN + GAP) + 24);
  // the scale: as tall as fits, until every column (its slots, with room for a label) fits the height
  let k = (H - 24) / biggest;
  const slots = (c: typeof nodes) => c.reduce((s, n) => s + Math.max(n.value * k, SLOT_MIN) + GAP, -GAP);
  for (let i = 0; i < 40 && Math.max(...cols.map(slots)) > H - 8; i++) k *= 0.93;
  const colX = (i: number) => 2 + (COLS > 1 ? (i * (SW - LABEL_W - NODE_W - 4)) / (COLS - 1) : 0);
  const pos = new Map<string, { x: number; y: number; h: number; col: number; out: number; in: number }>();
  cols.forEach((c, i) => {
    let y = (H - slots(c)) / 2;
    for (const n of c) {
      const h = Math.max(n.value * k, 2), slot = Math.max(n.value * k, SLOT_MIN);
      pos.set(n.id, { x: colX(i), y: y + (slot - h) / 2, h, col: i, out: 0, in: 0 });
      y += slot + GAP;
    }
  });
  const y = (id: string) => pos.get(id)!.y;
  // a node's links leave and arrive in the order of the nodes they join, so they do not cross needlessly
  const outs = [...links].sort((a, b) => y(a.to) - y(b.to)), ins = [...links].sort((a, b) => y(a.from) - y(b.from));
  const from = new Map<FlowLinkKey, number>(), to = new Map<FlowLinkKey, number>();
  for (const l of outs) { const p = pos.get(l.from)!; from.set(l, p.y + p.out); p.out += l.value * k; }
  for (const l of ins) { const p = pos.get(l.to)!; to.set(l, p.y + p.in); p.in += l.value * k; }
  const ribbons = links.map((l) => {
    const a = pos.get(l.from)!, b = pos.get(l.to)!, h = Math.max(l.value * k, 0.5);
    const x0 = a.x + NODE_W, x1 = b.x, xm = (x0 + x1) / 2, y0 = from.get(l)!, y1 = to.get(l)!;
    return `<path d="M${f1(x0)} ${f1(y0)}C${f1(xm)} ${f1(y0)} ${f1(xm)} ${f1(y1)} ${f1(x1)} ${f1(y1)}L${f1(x1)} ${f1(y1 + h)}C${f1(xm)} ${f1(y1 + h)} ${f1(xm)} ${f1(y0 + h)} ${f1(x0)} ${f1(y0 + h)}Z" fill="${l.color}" fill-opacity=".38"><title>${esc(label(nodes, l.from))} → ${esc(label(nodes, l.to))}: ${esc(money(l.value, cur))}</title></path>`;
  }).join('');
  const boxes = nodes.map((n) => {
    const p = pos.get(n.id)!;
    return `<rect x="${f1(p.x)}" y="${f1(p.y)}" width="${NODE_W}" height="${f1(p.h)}" fill="${n.color}"/>`
      + `<text class="bk-t" x="${f1(p.x + NODE_W + 6)}" y="${f1(p.y + p.h / 2)}" dominant-baseline="central">${esc(n.label)} <tspan class="bk-m">${esc(moneyShort(n.value, cur))}</tspan></text>`;
  }).join('');
  const titles = layers.map((l, i) => (cols[i].length ? `<text class="bk-m bk-h" x="${f1(colX(i))}" y="12">${LAYER_LABEL[l]}</text>` : '')).join('');
  return `<svg class="bk-svg" viewBox="0 0 ${SW} ${H + 16}" role="img" aria-label="Sankey diagram of the money: ${esc(layers.map((l) => LAYER_LABEL[l].toLowerCase()).join(', '))}"><g transform="translate(0 16)">${ribbons}${boxes}</g>${titles}</svg>`;
}
type FlowLinkKey = Flow['links'][number];
const label = (nodes: Flow['nodes'], id: string) => nodes.find((n) => n.id === id)?.label ?? '';

// ---- line chart: income and spending by month ----
const LW = 640, LH = 300, PL = 54, PR = 14, PT = 14, PB = 34;
// a round top for the y axis and the step between its lines
function niceMax(max: number): { top: number; step: number } {
  const raw = Math.max(max, 100) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return { top: step * 4, step };
}
export function lineSvg(rows: MonthRow[], cur: string): string {
  const { top, step } = niceMax(Math.max(...rows.map((r) => Math.max(r.income, r.spend))));
  const x = (i: number) => PL + (rows.length === 1 ? (LW - PL - PR) / 2 : (i * (LW - PL - PR)) / (rows.length - 1));
  const y = (v: number) => PT + (LH - PT - PB) * (1 - v / top);
  const grid = [0, 1, 2, 3, 4].map((i) => `<line class="bk-g" x1="${PL}" x2="${LW - PR}" y1="${f1(y(i * step))}" y2="${f1(y(i * step))}"/><text class="bk-m" x="${PL - 6}" y="${f1(y(i * step))}" text-anchor="end" dominant-baseline="central">${esc(moneyShort(i * step, cur))}</text>`).join('');
  const every = Math.ceil(rows.length / 8);
  const ticks = rows.map((r, i) => (i % every === 0 ? `<text class="bk-m" x="${f1(x(i))}" y="${LH - 12}" text-anchor="middle">${esc(monthLabel(r.month))}</text>` : '')).join('');
  const series = (key: 'income' | 'spend', color: string, name: string) => {
    const pts = rows.map((r, i) => `${f1(x(i))},${f1(y(r[key]))}`);
    return `<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`
      + rows.map((r, i) => `<circle cx="${f1(x(i))}" cy="${f1(y(r[key]))}" r="3.5" fill="${color}" class="bk-pt"><title>${esc(monthLabel(r.month, true))} · ${name}: ${esc(money(r[key], cur))}</title></circle>`).join('');
  };
  return `<svg class="bk-svg" viewBox="0 0 ${LW} ${LH}" role="img" aria-label="Line chart of monthly income and monthly spending">${grid}${ticks}${series('income', colorOf('ultramarine'), 'Income')}${series('spend', colorOf('red'), 'Spending')}</svg>`;
}

// ---- donut: one slice for each of the things the money went to ----
const R = 90, RI = 56;
export function donutSvg(slices: Slice[], centre: string, cur: string): string {
  const total = slices.reduce((s, x) => s + x.value, 0);
  let body = '';
  if (total > 0) {
    let a = -Math.PI / 2;
    if (slices.length === 1) body = `<circle cx="100" cy="100" r="${(R + RI) / 2}" fill="none" stroke="${slices[0].color}" stroke-width="${R - RI}"><title>${esc(slices[0].label)}: ${esc(money(slices[0].value, cur))}</title></circle>`;
    else for (const s of slices) {
      const b = a + (s.value / total) * Math.PI * 2, big = b - a > Math.PI ? 1 : 0;
      const p = (r: number, t: number) => `${f1(100 + r * Math.cos(t))} ${f1(100 + r * Math.sin(t))}`;
      body += `<path d="M${p(R, a)}A${R} ${R} 0 ${big} 1 ${p(R, b)}L${p(RI, b)}A${RI} ${RI} 0 ${big} 0 ${p(RI, a)}Z" fill="${s.color}" class="bk-slice"><title>${esc(s.label)}: ${esc(money(s.value, cur))} (${Math.round((s.value / total) * 100)}%)</title></path>`;
      a = b;
    }
  } else body = `<circle cx="100" cy="100" r="${(R + RI) / 2}" fill="none" class="bk-g" stroke-width="${R - RI}"/>`;
  return `<svg class="bk-svg bk-donut" viewBox="0 0 200 200" role="img" aria-label="Pie chart, total ${esc(centre)}">${body}<text class="bk-t bk-c" x="100" y="100" text-anchor="middle" dominant-baseline="central">${esc(centre)}</text></svg>`;
}
