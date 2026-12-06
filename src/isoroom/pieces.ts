// The rooms' furniture as the app draws it: the pictures in ./room-art.ts and ./room2-art.ts, with your changes from Kitty Gallery (Room furniture) over them.
// Kitty Gallery's live.ts puts the changes in; the room listens and draws again.
import { EMPTY_ROOM, ROOM_PIECES, type RoomPieceArt } from './room-art.ts';
import { BLUE_EMPTY, BLUE_PIECES } from './room2-art.ts';

// Every piece as its room's picture has it: the living room's, then the blue room's.
export const ALL_PIECES: RoomPieceArt[] = [...ROOM_PIECES, ...BLUE_PIECES];
// The empty rooms (Kitty Gallery's Isometric rooms), changed the same way as the pieces.
export const ROOM_SHELLS: { id: string; name: string; art: string[] }[] = [
  { id: 'iso-living', name: 'Living room', art: EMPTY_ROOM },
  { id: 'iso-blue', name: 'Blue room', art: BLUE_EMPTY },
];

const live = new Map<string, string[]>();
const listeners = new Set<() => void>();
let version = 0;
export const piecesVersion = () => version;
export const pieceArt = (id: string): string[] | undefined => live.get(id) ?? (ALL_PIECES.find((p) => p.id === id) ?? ROOM_SHELLS.find((p) => p.id === id))?.art;
export function usePieces(changed: { id: string; art: string[] }[]) {
  live.clear();
  for (const c of changed) live.set(c.id, c.art);
  version++;
  for (const fn of listeners) fn();
}
export const onPieces = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
