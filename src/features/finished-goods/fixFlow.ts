// Pure rules for fixing a finished-goods entry (review 2026-12-25, #4–#6, #21).
//  - The reason picks the buttons. "Entered twice" can only be removed (entering it again would make
//    the same duplicate); "Wrong item" removes it and goes back to the item list with the counts kept;
//    "Wrong count" removes it and reopens the same item with the counts to correct. The first action
//    is also what Enter does.
//  - A replacement voids the old entry only AFTER the new one is saved (see useFgOutbox).

import type { FgDraft } from './fgMath';

export type FixReason = 'wrongCount' | 'wrongItem' | 'twice' | 'other';
export type FixAction = 'reenter' | 'pickItem' | 'remove';

/** Buttons for a reason, first = the default (Enter). Empty until a reason is chosen. */
export function fixActions(reason: FixReason | ''): FixAction[] {
  switch (reason) {
    case 'twice':
      return ['remove'];
    case 'wrongItem':
      return ['pickItem'];
    case 'wrongCount':
      return ['reenter'];
    case 'other':
      return ['reenter', 'remove'];
    default:
      return [];
  }
}

/** The counts of an entry (or a refused one) as they were typed. */
export interface CountsLike {
  packs: number;
  loose: number;
  /** Pack size the entry used; null = the item's own. */
  packSizeUsed: number | null;
  note: string | null;
}

interface ItemLike {
  count_mode: 'unit' | 'pack';
  pack_size: number | null;
}

/**
 * The draft to reopen `item` with. Same item: the counts as they were (a pack-size override kept).
 * Another item (wrong item): packs and loose kept, the new item's own pack size; onto a unit item
 * the old total goes into the one count.
 */
export function prefillFrom(
  c: CountsLike,
  item: ItemLike,
  opts: { sameItem: boolean; oldPieces?: number | null } = { sameItem: true },
): Partial<FgDraft> {
  const note = c.note ?? '';
  if (item.count_mode === 'unit') {
    const total = opts.sameItem ? c.loose : (opts.oldPieces ?? c.loose);
    return { packs: '', loose: total ? String(total) : '', packSize: '', note };
  }
  const keepSize =
    opts.sameItem && c.packSizeUsed !== null && c.packSizeUsed !== item.pack_size
      ? String(c.packSizeUsed)
      : '';
  return {
    packs: c.packs ? String(c.packs) : '',
    loose: c.loose ? String(c.loose) : '',
    packSize: keepSize,
    note,
  };
}

/** Preview of a refused entry's pieces (the DB value is authoritative; null = unknown). */
export function previewPieces(c: CountsLike, item: ItemLike | undefined): number | null {
  if (!item) return null;
  if (item.count_mode === 'unit') return c.loose;
  const size = c.packSizeUsed ?? item.pack_size;
  return size === null ? null : c.packs * size + c.loose;
}

export interface ShiftDef {
  id: string;
  name: string;
  area_id: string;
  start_local: string;
  end_local: string;
}

/**
 * The shift names behind "My shift" / "Next shift" for the entry person (mirrors
 * app.resolve_entry_shift): own = their home shift when it is in this area, else the shift running
 * now; next = the area's shift that starts when own ends (else the next by start time). null = not
 * known (the screen then says just "My shift" / "Next shift").
 */
export function shiftChoiceNames(
  areaId: string | undefined,
  homeShiftId: string | null | undefined,
  shifts: readonly ShiftDef[],
  runningName: string | null | undefined,
): { own: string | null; next: string | null } {
  const area = shifts.filter((s) => s.area_id === areaId);
  const home = area.find((s) => s.id === homeShiftId);
  const own = home ?? area.find((s) => s.name === runningName) ?? null;
  if (!own) return { own: runningName ?? null, next: null };
  const others = area.filter((s) => s.name !== own.name);
  if (others.length === 0) return { own: own.name, next: null };
  const startsAtEnd = others.find((s) => s.start_local === own.end_local);
  const byStart = [...others].sort((a, b) => a.start_local.localeCompare(b.start_local));
  const after = byStart.find((s) => s.start_local > own.start_local) ?? byStart[0];
  return { own: own.name, next: (startsAtEnd ?? after)?.name ?? null };
}

/** A stored "Remove and enter again": void `voidId` once the entry `clientId` is saved. */
export interface Replacement {
  /** client_id of the new entry. */
  clientId: string;
  /** id of the entry it replaces. */
  voidId: string;
  reason: string;
  failed?: boolean;
}

/**
 * Settles stored replacements against the outbox (pure apart from `voidOld`). Returns the list to
 * keep.
 */
export async function settleReplacements(
  list: readonly Replacement[],
  waitingIds: ReadonlySet<string>,
  refusedIds: ReadonlySet<string>,
  voidOld: (r: Replacement) => Promise<'ok' | 'retry' | 'refused'>,
): Promise<Replacement[]> {
  const keep: Replacement[] = [];
  for (const r of list) {
    if (r.failed || waitingIds.has(r.clientId)) {
      keep.push(r);
      continue;
    }
    if (refusedIds.has(r.clientId)) continue; // the new one was refused: the old one stays
    const out = await voidOld(r);
    if (out === 'retry') keep.push(r);
    else if (out === 'refused') keep.push({ ...r, failed: true });
  }
  return keep;
}
