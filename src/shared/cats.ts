// What Kitty Mart's categories and Kitty Litterbox's have in common: the colours, and the small rules for naming, picking an
// icon and a colour, and where a new one goes (before "Other", which stays last).
export const OTHER = 'other';
export const CAT_COLORS = ['pink', 'lavender', 'blue', 'mint', 'lemon', 'peach'] as const;   // the notes' window colours
export type CatColor = (typeof CAT_COLORS)[number];

// Another category already has this name (case does not matter); `id` is the one being changed, null for a new one.
export const nameTaken = (cats: { id: string; name: string }[], name: string, id: string | null) =>
  cats.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase());
export const cleanIcon = (icon: string) => (/^[a-z0-9-]{1,20}$/.test(icon) ? icon : 'bag');
export const cleanColor = (color: string): CatColor => ((CAT_COLORS as readonly string[]).includes(color) ? color : 'lavender') as CatColor;
// Puts a new category into the list, before Other (or last when there is none).
export function insertBeforeOther<C extends { id: string }>(cats: C[], made: C) {
  const at = cats.findIndex((c) => c.id === OTHER);
  cats.splice(at < 0 ? cats.length : at, 0, made);
}
