import { describe, expect, it } from 'vitest';
import {
  addEntries, deleteGroup, deleteMetric, dayValue, editEntry, emptyData, entriesOn, metricsOf, parseValue, pieces, rangeProblem, removeEntry, sanitize,
  saveGroup, saveMetric, series, statsOf, statusOf, totalOn, type Metric, type TrackData,
} from './model.ts';

const metric = (d: TrackData, id: string) => d.metrics.find((m) => m.id === id)!;
const withEntries = (): TrackData => {
  let d = emptyData();
  d = addEntries(d, '2026-03-01', 'Lunch', [{ metric: 'm-protein', value: 30 }, { metric: 'm-kcal', value: 650 }])!.data;
  d = addEntries(d, '2026-03-01', 'Dinner', [{ metric: 'm-protein', value: 45.5 }])!.data;
  return d;
};

describe('starting data', () => {
  it('has Nutrients first, with no ranges', () => {
    const d = emptyData();
    expect(d.groups[0].name).toBe('Nutrients');
    expect(metricsOf(d, 'g-nutrients').map((m) => m.name)).toContain('Protein');
    expect(d.metrics.every((m) => m.min === null && m.max === null && m.ideal === null)).toBe(true);
  });
  it('is its own sanitized form', () => expect(sanitize(emptyData())).toEqual(emptyData()));
});

describe('parseValue', () => {
  it.each([['12', 12], ['12,5', 12.5], ['12.5', 12.5], ['1.250', 1250], ['0.250', 0.25], ['1,234.5', 1234.5], [' 8 ', 8]])('%s', (t, n) => expect(parseValue(t)).toBe(n));
  it.each(['', 'abc', '-3', '1e5'])('refuses %s', (t) => expect(parseValue(t)).toBeNull());
});

describe('a day', () => {
  it('totals, averages, takes the highest or the latest', () => {
    const v = [{ value: 2 }, { value: 6 }, { value: 4 }];
    expect(dayValue({ how: 'sum' }, v)).toBe(12);
    expect(dayValue({ how: 'avg' }, v)).toBe(4);
    expect(dayValue({ how: 'max' }, v)).toBe(6);
    expect(dayValue({ how: 'last' }, v)).toBe(4);
    expect(dayValue({ how: 'sum' }, [])).toBeNull();
  });
  it('adds several things at once, with the same note', () => {
    const d = withEntries();
    expect(d.entries).toHaveLength(3);
    expect(totalOn(d, metric(d, 'm-protein'), '2026-03-01')).toBe(75.5);
    expect(entriesOn(d, 'm-kcal', '2026-03-01')[0].note).toBe('Lunch');
  });
  it('refuses a thing that does not exist, a bad day, or nothing', () => {
    const d = emptyData();
    expect(addEntries(d, '2026-03-01', '', [{ metric: 'nope', value: 1 }])).toBeNull();
    expect(addEntries(d, '2026-13-01', '', [{ metric: 'm-kcal', value: 1 }])).toBeNull();
    expect(addEntries(d, '2026-03-01', '', [])).toBeNull();
  });
  it('edits and removes an entry', () => {
    const d = withEntries(), id = d.entries[0].id;
    expect(editEntry(d, id, { day: '2026-03-02', value: 31, note: 'x' })!.entries[0]).toMatchObject({ day: '2026-03-02', value: 31, note: 'x' });
    expect(removeEntry(d, id).entries).toHaveLength(2);
  });
});

describe('the range', () => {
  const m = { min: 1500, max: 2500 };
  it('is red outside the minimum and the maximum', () => {
    expect(statusOf(m, 2000)).toBe('ok');
    expect(statusOf(m, 1000)).toBe('low');
    expect(statusOf(m, 3000)).toBe('high');
    expect(statusOf(m, 1500)).toBe('ok');
    expect(statusOf(m, 2500)).toBe('ok');
  });
  it('has no status with no range, or no value', () => {
    expect(statusOf({ min: null, max: null }, 5)).toBe('none');
    expect(statusOf(m, null)).toBe('none');
  });
  it('is only red above the maximum while the day is not over', () => {
    expect(statusOf(m, 1000, true)).toBe('ok');
    expect(statusOf(m, 3000, true)).toBe('high');
  });
  it('works with only a minimum or only a maximum', () => {
    expect(statusOf({ min: 7, max: null }, 5)).toBe('low');
    expect(statusOf({ min: 7, max: null }, 99)).toBe('ok');
    expect(statusOf({ min: null, max: 10000 }, 12000)).toBe('high');
  });
  it('says when the ideal, minimum and maximum do not fit', () => {
    expect(rangeProblem({ min: 5, ideal: null, max: 3 })).not.toBeNull();
    expect(rangeProblem({ min: 5, ideal: 4, max: 9 })).not.toBeNull();
    expect(rangeProblem({ min: 5, ideal: 10, max: 9 })).not.toBeNull();
    expect(rangeProblem({ min: 5, ideal: 7, max: 9 })).toBeNull();
    expect(rangeProblem({ min: null, ideal: null, max: null })).toBeNull();
  });
});

describe('the line is cut where it crosses the range', () => {
  const m = { min: 6, max: 9 };
  it('stays whole when it stays inside', () => expect(pieces(m, { n: 0, value: 7 }, { n: 1, value: 8 })).toEqual([{ x0: 0, y0: 7, x1: 1, y1: 8, bad: false }]));
  it('turns red from the maximum on', () => {
    const p = pieces(m, { n: 0, value: 8 }, { n: 2, value: 10 });
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ x1: 1, y1: 9, bad: false });
    expect(p[1]).toMatchObject({ x0: 1, y0: 9, bad: true });
  });
  it('crosses both edges: red, fine, red', () => {
    const p = pieces(m, { n: 0, value: 4 }, { n: 1, value: 11 });
    expect(p.map((x) => x.bad)).toEqual([true, false, true]);
  });
  it('is red all along when both ends are out the same way', () => expect(pieces(m, { n: 0, value: 10 }, { n: 1, value: 12 }).every((p) => p.bad)).toBe(true));
});

describe('series and stats', () => {
  it('has a point for each day with entries, oldest first, and counts the days in range', () => {
    let d = saveMetric(emptyData(), 'm-protein', { group: 'g-nutrients', name: 'Protein', unit: 'g', how: 'sum', color: 'red', ideal: 100, min: 80, max: 140 })!.data;
    for (const [day, v] of [['2026-03-03', 90], ['2026-03-01', 50], ['2026-03-02', 150]] as const) d = addEntries(d, day, '', [{ metric: 'm-protein', value: v }])!.data;
    const pts = series(d, 'm-protein');
    expect(pts.map((p) => p.value)).toEqual([50, 150, 90]);
    const s = statsOf(metric(d, 'm-protein'), pts, 0);
    expect(s).toMatchObject({ days: 3, inRange: 1, ranged: true, latest: 90 });
    expect(s.average).toBeCloseTo(96.67, 1);
  });
  it('is limited to the days asked for', () => expect(series(withEntries(), 'm-protein', 0, 1)).toEqual([]));
});

describe('things and groups', () => {
  const edit = { group: 'g-nutrients', name: 'Sugar', unit: 'g', how: 'sum', color: 'pink', ideal: null, min: null, max: 50 };
  it('adds a thing, and refuses a name taken in its group or a range that makes no sense', () => {
    const r = saveMetric(emptyData(), null, edit)!;
    expect(metricsOf(r.data, 'g-nutrients').some((m) => m.name === 'Sugar')).toBe(true);
    expect(saveMetric(r.data, null, edit)).toBeNull();
    expect(saveMetric(r.data, null, { ...edit, name: 'Salt', min: 9, max: 3 })).toBeNull();
    expect(saveMetric(r.data, null, { ...edit, name: 'Salt', group: 'nope' })).toBeNull();
  });
  it('lets the same name live in another group', () => expect(saveMetric(emptyData(), null, { ...edit, name: 'Steps', group: 'g-nutrients' })).not.toBeNull());
  it('deleting a thing deletes its entries', () => {
    const d = deleteMetric(withEntries(), 'm-protein');
    expect(d.entries.every((e) => e.metric !== 'm-protein')).toBe(true);
    expect(d.entries).toHaveLength(1);
  });
  it('adds, renames and deletes a group with what is in it, but keeps the last', () => {
    const d0 = withEntries(), r = saveGroup(d0, null, 'Skin')!;
    expect(saveGroup(r.data, null, 'skin')).toBeNull();
    expect(saveGroup(r.data, r.id, 'Face')!.data.groups.find((g) => g.id === r.id)!.name).toBe('Face');
    const gone = deleteGroup(d0, 'g-nutrients')!;
    expect(gone.metrics.some((m) => m.group === 'g-nutrients')).toBe(false);
    expect(gone.entries).toHaveLength(0);
    let one = d0;
    for (const g of ['g-activity', 'g-body']) one = deleteGroup(one, g)!;
    expect(deleteGroup(one, 'g-nutrients')).toBeNull();
  });
});

describe('sanitize', () => {
  it('drops an entry of a thing that is gone, a bad value or a bad day', () => {
    const d = withEntries();
    const raw = JSON.parse(JSON.stringify(d));
    raw.entries.push({ id: 'x1', metric: 'gone', day: '2026-03-01', value: 1, note: '' }, { id: 'x2', metric: 'm-kcal', day: '2026-03-01', value: -4, note: '' }, { id: 'x3', metric: 'm-kcal', day: 'nope', value: 4, note: '' });
    expect(sanitize(raw).entries).toHaveLength(3);
  });
  it('drops a range that makes no sense', () => {
    const raw = JSON.parse(JSON.stringify(emptyData()));
    raw.metrics[0].min = 9; raw.metrics[0].max = 3;
    expect(sanitize(raw).metrics[0]).toMatchObject({ min: null, max: null });
  });
  it('starts over from nothing usable', () => expect(sanitize('x')).toEqual(emptyData()));
});

describe('colours', () => {
  it('never lets a thing be red, which is what the plot turns outside the range', () => {
    const r = saveMetric(emptyData(), null, { group: 'g-nutrients', name: 'Sugar', unit: 'g', how: 'sum', color: 'red', ideal: null, min: null, max: null })!;
    expect(r.data.metrics.find((m) => m.id === r.id)!.color).not.toBe('red');
    expect(emptyData().metrics.every((m) => m.color !== 'red')).toBe(true);
  });
});
