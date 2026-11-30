import { dayOf } from './shared/dates.ts';
import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { isZip, packBackup, unpackBackup } from './backup.ts';
import { dayFromName, dayName, entryFromMarkdown, entryToMarkdown, monthFromKey, monthKey, sanitizeExtras, type DiaryEntry } from './diary/model.ts';

const day = Math.round(Date.UTC(2026, 9, 12) / 86_400_000);

describe('diary markdown', () => {
  it('round-trips a title, a star and a linked note', () => {
    const e: DiaryEntry = { text: 'x', title: 'Big: day', star: 'sad', note: 'Shopping', updated: 7 };
    expect(entryFromMarkdown(entryToMarkdown(e))).toEqual({ ...e, mood: undefined, photo: false });
    expect(entryFromMarkdown('---\nstar: gold\nupdated: 1\n---\nhi')?.star).toBeUndefined();
  });
  it('packs a page with four photos and unpacks them in order', () => {
    const d = dayOf(2026, 9, 12);
    const b = unpackBackup(packBackup({ game: {}, diary: { [d]: { text: 'x', photo: true, updated: 1 } }, photos: { [d]: new Uint8Array([1]) }, morePhotos: { [d]: [new Uint8Array([2]), new Uint8Array([3]), new Uint8Array([4])] } }));
    expect(b.diary[d].photos).toBe(4);
    expect(b.photos[d]).toEqual(new Uint8Array([1]));
    expect(b.morePhotos?.[d].map((x) => x[0])).toEqual([2, 3, 4]);
  });
  it('keeps the Titles and Starry Nights options', () => {
    expect(sanitizeExtras({ titles: true, starry: true })).toEqual({ titles: true, starry: true });
    expect(sanitizeExtras({ titles: 'yes', starry: 1 })).toEqual({});
  });
  it('round-trips text with newlines, quotes and dashes', () => {
    const e: DiaryEntry = { text: 'Dear diary,\n\n"Quoted" --- not a fence\n---\nlast line', mood: 'calm', photo: true, updated: 1760000000000 };
    expect(entryFromMarkdown(entryToMarkdown(e))).toEqual(e);
  });
  it('round-trips an empty page with only a mood', () => {
    const e: DiaryEntry = { text: '', mood: 'sad', photo: false, updated: 5 };
    expect(entryFromMarkdown(entryToMarkdown(e))).toEqual(e);
  });
  it('is readable by a human', () => {
    expect(entryToMarkdown({ text: 'Hi', mood: 'joyful', updated: 1 })).toBe('---\nmood: joyful\nupdated: 1\n---\nHi\n');
  });
  it('round-trips a second emotion, your own word and the weather', () => {
    const e: DiaryEntry = { text: 'x', mood: 'joyful', mood2: 'tired', feeling: 'cosy: but sleepy', weather: 'snow', updated: 3 };
    expect(entryFromMarkdown(entryToMarkdown(e))).toEqual({ ...e, photo: false });
  });
  it('drops a second emotion that has no first or repeats it, and an unknown weather', () => {
    const e = entryFromMarkdown('---\nmood2: sad\nweather: hail storm!\nupdated: 1\n---\nx');
    expect(e?.mood).toBeUndefined(); expect(e?.mood2).toBeUndefined(); expect(e?.weather).toBeUndefined();
    expect(entryFromMarkdown('---\nmood: sad\nmood2: sad\nupdated: 1\n---\nx')?.mood2).toBeUndefined();
  });
  it('ignores an unknown mood and rejects files without frontmatter', () => {
    expect(entryFromMarkdown('---\nmood: furious\nupdated: 1\n---\nx')?.mood).toBeUndefined();
    expect(entryFromMarkdown('just text')).toBeNull();
  });
});

describe('diary page icon', () => {
  it('keeps an icon shown instead of photos, and drops it when the page has photos or the name is not one', () => {
    const e: DiaryEntry = { text: 'Hi', mood: undefined, icon: 'teapot', photo: false, updated: 1 };
    expect(entryToMarkdown(e)).toContain('\nicon: teapot\n');
    expect(entryFromMarkdown(entryToMarkdown(e))).toEqual(e);
    expect(entryToMarkdown({ ...e, photo: true })).not.toContain('icon:');
    expect(entryFromMarkdown('---\nphoto: yes\nicon: star\nupdated: 1\n---\nx')?.icon).toBeUndefined();
    expect(entryFromMarkdown('---\nicon: <b>\nupdated: 1\n---\nx')?.icon).toBeUndefined();
  });
});

describe('day names', () => {
  it('maps days to ISO dates and back', () => {
    expect(dayName(day)).toBe('2026-10-12');
    expect(dayFromName('2026-10-12')).toBe(day);
    expect(dayFromName('2026-02-30')).toBeNull();
    expect(dayFromName('nope')).toBeNull();
  });
});

describe('.kitty backup', () => {
  const photo = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const entries = { [day]: { text: 'a', mood: 'calm' as const, photo: true, updated: 1 }, [day + 1]: { text: 'b', updated: 2 } };

  it('round-trips game, diary and photos', () => {
    const zip = packBackup({ game: { v: 1, state: { cats: [] } }, diary: entries, photos: { [day]: photo } });
    expect(isZip(zip)).toBe(true);
    const back = unpackBackup(zip);
    expect(back.game).toEqual({ v: 1, state: { cats: [] } });
    expect(back.diary[day]).toEqual({ text: 'a', mood: 'calm', photo: true, updated: 1 });
    expect(back.diary[day + 1].photo).toBe(false);
    expect([...back.photos[day]]).toEqual([...photo]);
  });
  it('drops photos that have no diary page', () => {
    const back = unpackBackup(packBackup({ game: {}, diary: {}, photos: { [day]: photo } }));
    expect(back.photos).toEqual({});
  });
  it('carries Pawchievement\'s save inside, untouched', () => {
    const ach = new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9]);   // stands for the nested save file
    const back = unpackBackup(packBackup({ game: { v: 1 }, diary: {}, photos: {}, achievement: ach }));
    expect(back.game).toEqual({ v: 1 });
    expect([...back.achievement!]).toEqual([...ach]);
    expect(unpackBackup(packBackup({ game: {}, diary: {}, photos: {} })).achievement).toBeUndefined();
  });
  it('still loads a format 1 file from before', () => {
    const old = zipSync({ 'manifest.json': strToU8('{"app":"habit-kitty","format":1}'), 'game.json': strToU8('{"v":1}') });
    expect(unpackBackup(old).game).toEqual({ v: 1 });
  });
  it('reads an older Pawchievement save file as achievements only', () => {
    const achOnly = zipSync({ 'manifest.json': strToU8('{"app":"achievement-kitty","format":1}'), 'data.json': strToU8('{}') });
    const back = unpackBackup(achOnly);
    expect(back.game).toBeNull();
    expect([...back.achievement!]).toEqual([...achOnly]);
  });
  it('rejects zips that are not backups and non-zips', () => {
    expect(() => unpackBackup(zipSync({ 'x.txt': strToU8('hi') }))).toThrow();
    expect(() => unpackBackup(strToU8('{"v":1}'))).toThrow();
    expect(isZip(strToU8('{"v":1}'))).toBe(false);
  });
});

describe('reflections, people and settings in a backup', () => {
  it('round-trips them', () => {
    const extras = { trackamaniac: true, moodNames: { joyful: 'Yay' }, people: [{ id: 'p1', name: 'Mum', month: 3, day: 14, year: 1965, note: 'cake' }] };
    const back = unpackBackup(packBackup({ game: {}, diary: {}, photos: {}, reflections: { '2026-10': { text: 'A good month.\n\nMore.', updated: 7 } }, extras }));
    expect(back.reflections).toEqual({ '2026-10': { text: 'A good month.\n\nMore.', updated: 7 } });
    expect(back.extras).toEqual(extras);
  });
  it('leaves them out of the file when there are none, and reads old files without them', () => {
    const back = unpackBackup(packBackup({ game: {}, diary: {}, photos: {} }));
    expect(back.reflections).toEqual({});
    expect(back.extras).toEqual({});
  });
  it('drops an empty reflection and a month that is not a month', () => {
    const back = unpackBackup(packBackup({ game: {}, diary: {}, photos: {}, reflections: { '2026-10': { text: '  ', updated: 1 }, '2026-13': { text: 'x', updated: 1 } } }));
    expect(back.reflections).toEqual({});
  });
});

describe('sanitizeExtras', () => {
  it('keeps well-formed people and known moods and drops the rest', () => {
    const out = sanitizeExtras({ trackamaniac: 'yes', moodNames: { joyful: ' Yay ', furious: 'x', calm: 5 },
      people: [{ name: 'A', month: 2, day: 29 }, { name: 'B', month: 2, day: 30 }, { name: '', month: 1, day: 1 }, { name: 'C', month: 1, day: 1, year: 'x' }, null] });
    expect(out.trackamaniac).toBeUndefined();
    expect(out.moodNames).toEqual({ joyful: 'Yay' });
    expect(out.people?.map((p) => p.name)).toEqual(['A', 'C']);
    expect(out.people?.[1].year).toBeUndefined();
  });
  it('copes with nonsense', () => {
    expect(sanitizeExtras(null)).toEqual({});
    expect(sanitizeExtras('x')).toEqual({});
    expect(sanitizeExtras({ people: 'no' })).toEqual({});
  });
});

describe('month keys', () => {
  it('maps a 0-based month to YYYY-MM and back', () => {
    expect(monthKey(2026, 9)).toBe('2026-10');
    expect(monthFromKey('2026-10')).toEqual({ y: 2026, m: 9 });
    expect(monthFromKey('2026-00')).toBeNull();
    expect(monthFromKey('nope')).toBeNull();
  });
});

describe('notes in a backup', () => {
  it('round-trips them, as .md files named after the note', () => {
    const notes = { 'Shopping ideas': '- milk\n- [ ] eggs', 'Zażółć': 'unicode ok' };
    const back = unpackBackup(packBackup({ game: {}, diary: {}, photos: {}, notes }));
    expect(back.notes).toEqual(notes);
  });
  it('reads a backup without notes, and ignores names that are not safe', () => {
    expect(unpackBackup(packBackup({ game: {}, diary: {}, photos: {} })).notes).toEqual({});
    const bad = unpackBackup(zipSync({ 'manifest.json': strToU8('{"app":"habit-kitty","format":2}'), 'game.json': strToU8('{}'), 'notes/a:b.md': strToU8('x'), 'notes/ok.md': strToU8('y') }));
    expect(bad.notes).toEqual({ ok: 'y' });
  });
});

describe('Kitty Litterbox in a backup', () => {
  it('round-trips its chores, and an older backup without them reads fine', () => {
    const litterbox = JSON.stringify({ v: 1, chores: [], cats: [], alerts: { on: true, hour: 9, minute: 30 } });
    expect(unpackBackup(packBackup({ game: {}, diary: {}, photos: {}, litterbox })).litterbox).toBe(litterbox);
    const bank = JSON.stringify({ v: 1, currency: 'EUR', types: [], cats: [], subs: [], entries: [] });
    expect(unpackBackup(packBackup({ game: {}, diary: {}, photos: {}, bank })).bank).toBe(bank);
    expect(unpackBackup(packBackup({ game: {}, diary: {}, photos: {} })).litterbox).toBeUndefined();
  });
});
