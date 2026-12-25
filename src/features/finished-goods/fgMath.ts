// Pure helpers for finished-goods entry (PRD E1/E2). The database computes `pieces`
// (packs × pack_size_used + loose_pieces); everything here is a PREVIEW or a pre-check that mirrors
// the record_finished_goods limits (20261106030529), so the phone catches a mistake before it is
// stored. The server stays the final validator.

export type CountMode = 'unit' | 'pack';

/** Limits enforced by record_finished_goods (PRD §4.9). */
export const LIMITS = {
  packsMax: 10_000,
  looseMax: 100_000,
  packSizeMin: 1,
  packSizeMax: 10_000,
  noteMax: 140,
} as const;

/** Over this many pieces in one entry, ask a second time (PRD E1). */
export const BIG_ENTRY_PIECES = 5_000;

export interface FgItem {
  id: string;
  count_mode: CountMode;
  pack_size: number | null;
}

export interface FgDraft {
  /** Typed text of the packs field ('' = 0). Unit items ignore it. */
  packs: string;
  /** Typed text of the loose / count field ('' = 0). */
  loose: string;
  /** Pack size override text for this entry only ('' = the item's pack size). */
  packSize: string;
  note: string;
}

export const emptyDraft = (): FgDraft => ({ packs: '', loose: '', packSize: '', note: '' });

export type FgProblem =
  | 'NOTHING' // all zero
  | 'NOT_A_NUMBER' // something other than digits
  | 'PACKS_RANGE'
  | 'LOOSE_RANGE'
  | 'PACK_SIZE_RANGE'
  | 'NO_PACK_SIZE' // packs entered but the item has no pack size and none was typed
  | 'NOTE_TOO_LONG';

export interface FgCheck {
  ok: boolean;
  problems: FgProblem[];
  /** What would be sent (null when not ok). */
  args: {
    packs: number;
    loose: number;
    /** null = let the server use the item's pack size; unit items always null. */
    packSizeUsed: number | null;
    note: string | null;
  } | null;
  /** Preview only: the DB value is authoritative. null when it can't be worked out. */
  pieces: number | null;
  /** The pack size the preview used (override, else the item's). */
  packSize: number | null;
  /** loose ≥ pack size: warn, don't block (frontend rule). */
  looseWarning: boolean;
  /** pieces > 5,000: needs a second confirmation. */
  big: boolean;
}

/** '' → 0; digits only → the number; anything else → null. */
export function parseCount(text: string): number | null {
  const t = text.trim();
  if (t === '') return 0;
  if (!/^\d{1,7}$/.test(t)) return null;
  return Number(t);
}

/** Validates a draft against the DB limits and builds the preview. */
export function checkDraft(item: FgItem, d: FgDraft): FgCheck {
  const problems: FgProblem[] = [];
  const unit = item.count_mode === 'unit';
  const packs = unit ? 0 : parseCount(d.packs);
  const loose = parseCount(d.loose);
  const override = unit || d.packSize.trim() === '' ? null : parseCount(d.packSize);
  if (
    packs === null ||
    loose === null ||
    (override === null && !unit && d.packSize.trim() !== '')
  ) {
    problems.push('NOT_A_NUMBER');
  }
  if (packs !== null && packs > LIMITS.packsMax) problems.push('PACKS_RANGE');
  if (loose !== null && loose > LIMITS.looseMax) problems.push('LOOSE_RANGE');
  if (override !== null && (override < LIMITS.packSizeMin || override > LIMITS.packSizeMax)) {
    problems.push('PACK_SIZE_RANGE');
  }
  const packSize = unit ? null : (override ?? item.pack_size);
  if (!unit && (packs ?? 0) > 0 && !packSize) problems.push('NO_PACK_SIZE');
  if (packs !== null && loose !== null && packs + loose === 0) problems.push('NOTHING');
  const note = d.note.trim();
  if ([...note].length > LIMITS.noteMax) problems.push('NOTE_TOO_LONG');

  const pieces =
    packs !== null && loose !== null && (packs === 0 || packSize)
      ? packs * (packSize ?? 0) + loose
      : null;
  const ok = problems.length === 0;
  return {
    ok,
    problems,
    args: ok
      ? {
          packs: packs as number,
          loose: loose as number,
          packSizeUsed: override,
          note: note === '' ? null : note,
        }
      : null,
    pieces,
    packSize,
    looseWarning: !unit && !!packSize && loose !== null && loose >= packSize,
    big: pieces !== null && pieces > BIG_ENTRY_PIECES,
  };
}

/** Keypad press on a field's text: a digit, 'back' or 'clear'. Caps at 7 digits, no leading 0s. */
export function pressKey(text: string, key: string): string {
  if (key === 'clear') return '';
  if (key === 'back') return text.slice(0, -1);
  if (!/^\d$/.test(key)) return text;
  if (text.length >= 7) return text;
  return text === '0' ? key : text + key;
}

// ── Item list: recent first, then by category, with search ──────────────────

export interface ListItem extends FgItem {
  name: string;
  category: string;
  sort_order: number;
  washed: boolean;
  active: boolean;
}

/** Only items that are finished goods: active and washed (soil bags are refused by the RPC). */
export function finishingItems<T extends ListItem>(items: readonly T[]): T[] {
  return items.filter((i) => i.active && i.washed);
}

/** Lower-case, accents removed: "Servilletas Café" matches "cafe". */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Every search word must start a word of the name. */
export function matchesSearch(name: string, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const nameWords = fold(name)
    .split(/[\s/()×x,.-]+/)
    .filter(Boolean);
  return words.every((w) => nameWords.some((n) => n.startsWith(w)) || fold(name).includes(w));
}

export const CATEGORY_ORDER = ['linen', 'towel', 'apparel', 'mat', 'mop', 'other'] as const;

export interface ItemSection<T> {
  key: string; // 'recent' or a category
  items: T[];
}

/**
 * Sections for the picker: "recent" (most recent first, at most `maxRecent`), then each category in
 * CATEGORY_ORDER with the items in sort_order then name. A recent item also stays in its category.
 * With a search, one flat 'results' section of the matches (recent ones first).
 */
export function itemSections<T extends ListItem>(
  items: readonly T[],
  recentIds: readonly string[],
  query: string,
  nameOf: (i: T) => string,
  maxRecent = 6,
): ItemSection<T>[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const recent = recentIds
    .map((id) => byId.get(id))
    .filter((i): i is T => !!i)
    .slice(0, maxRecent);
  const sorted = [...items].sort(
    (a, b) => a.sort_order - b.sort_order || nameOf(a).localeCompare(nameOf(b)),
  );
  if (query.trim() !== '') {
    const rank = new Map(recent.map((r, n) => [r.id, n]));
    const hits = sorted
      .filter((i) => matchesSearch(nameOf(i), query))
      .sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
    return [{ key: 'results', items: hits }];
  }
  const sections: ItemSection<T>[] = [];
  if (recent.length > 0) sections.push({ key: 'recent', items: recent });
  const known = new Set<string>(CATEGORY_ORDER);
  for (const c of CATEGORY_ORDER) {
    const inCat = sorted.filter((i) => i.category === c);
    if (inCat.length > 0) sections.push({ key: c, items: inCat });
  }
  const rest = sorted.filter((i) => !known.has(i.category));
  if (rest.length > 0) sections.push({ key: 'other', items: rest });
  return sections;
}

// ── Recent items (device memory, per account) ───────────────────────────────

export interface RecentItem {
  itemId: string;
  /** The pack size override last used for it, if any ('' = the item's own). */
  packSize: string;
}

export const MAX_RECENT = 12;

/** Moves an item to the front of the recent list, remembering its last pack size override. */
export function pushRecent(list: readonly RecentItem[], next: RecentItem): RecentItem[] {
  return [next, ...list.filter((r) => r.itemId !== next.itemId)].slice(0, MAX_RECENT);
}

export function parseRecent(raw: string | null): RecentItem[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(v)) return [];
    return v
      .filter(
        (r): r is RecentItem =>
          typeof r === 'object' &&
          r !== null &&
          typeof (r as RecentItem).itemId === 'string' &&
          typeof (r as RecentItem).packSize === 'string',
      )
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

// ── Shift totals (from the entry rows the server returns) ───────────────────

export interface EntryRow {
  id: string;
  item_type_id: string;
  packs: number;
  pack_size_used: number | null;
  loose_pieces: number;
  /** Generated by the database. */
  pieces: number | null;
  occurred_at: string;
  voided_at: string | null;
}

export interface ItemTotal {
  itemId: string;
  packs: number;
  loose: number;
  pieces: number;
  entries: number;
}

/** Totals per item over non-voided entries, using the database's `pieces`. Biggest first. */
export function shiftTotals(rows: readonly EntryRow[]): { items: ItemTotal[]; pieces: number } {
  const map = new Map<string, ItemTotal>();
  for (const r of rows) {
    if (r.voided_at) continue;
    const t = map.get(r.item_type_id) ?? {
      itemId: r.item_type_id,
      packs: 0,
      loose: 0,
      pieces: 0,
      entries: 0,
    };
    t.packs += r.packs;
    t.loose += r.loose_pieces;
    t.pieces += r.pieces ?? 0;
    t.entries += 1;
    map.set(r.item_type_id, t);
  }
  const items = [...map.values()].sort((a, b) => b.pieces - a.pieces);
  return { items, pieces: items.reduce((n, t) => n + t.pieces, 0) };
}

/** Undo window after a save (PRD E1: 10 seconds; a11y prefs may raise it to 60). */
export function undoSeconds(pref: unknown): number {
  const n = typeof pref === 'number' && Number.isFinite(pref) ? Math.round(pref) : 10;
  return Math.min(60, Math.max(10, n));
}
