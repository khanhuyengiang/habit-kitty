// Small pure helpers for building HTML strings, shared by every screen.

// Escapes text for HTML (also inside attribute values).
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// "Fri 22 May" for a day number (days since 1 Jan 1970, as the Litterbox and Bank models count them).
export const dayLabel = (n: number) => new Date(n * 86_400_000).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// The <option>s of a <select>: [value, text] rows, `cur` selected.
export const options = (rows: [string, string][], cur: string) =>
  rows.map(([v, t]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(t)}</option>`).join('');

// "1 kitty", "3 kitties": `many` defaults to adding an s.
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The element with this id (every screen's markup is in the page, so it is there).
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
