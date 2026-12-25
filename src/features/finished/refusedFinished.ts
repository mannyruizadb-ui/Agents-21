// "Enter it again" for a finished-goods line the server refused (review 2026-12-25, #3). The refused
// line stays on screen until it is entered again or the person taps "Throw away": nothing a person
// counted disappears on its own. Pure: the page owns the state and the outbox call.

import type { RejectedFinished } from './finishedOutbox';
import { parseCount, type Amount, type FinishItem } from './finishedLogic';

/** The fields the re-entry card shows, prefilled from the refused line. */
export interface ReentryFields {
  /** Packs box text, or null when the line had no packs (the card shows one "Pieces" box). */
  packs: string | null;
  loose: string;
}

export function reentryFields(r: Pick<RejectedFinished, 'packs' | 'loose'>): ReentryFields {
  return { packs: r.packs > 0 ? String(r.packs) : null, loose: r.loose > 0 ? String(r.loose) : '' };
}

/** Parse a box: empty or 0 = 0; otherwise a whole count (null = not valid). */
function parseBox(text: string): number | null {
  if (/^\s*0*\s*$/.test(text)) return 0;
  return parseCount(text);
}

/**
 * The amount to send again, or null when the boxes aren't valid or add up to nothing. A packs line
 * uses the pack size it was entered with, else the item's current pack size; with no pack size at all
 * packs can't be counted (CONVERSION_MISSING), so null.
 */
export function reentryAmount(
  r: Pick<RejectedFinished, 'packSizeUsed'>,
  item: Pick<FinishItem, 'pack_size'> | undefined,
  f: ReentryFields,
): Amount | null {
  const packs = f.packs === null ? 0 : parseBox(f.packs);
  const loose = parseBox(f.loose);
  if (packs === null || loose === null) return null;
  const packSize = r.packSizeUsed ?? item?.pack_size ?? null;
  if (packs > 0 && (packSize === null || packSize <= 0)) return null;
  if (packs === 0 && loose === 0) return null;
  return { packs, loose, packSize };
}

/**
 * After the new line was handed to the outbox: may the old refused line go? Yes once the new line is
 * saved, waiting on the device, or itself refused (it then shows in its place). No when the device
 * couldn't store it: the old line is all that's left of the count.
 */
export function dropRefusedAfter(kind: 'saved' | 'waiting' | 'rejected' | 'notStored'): boolean {
  return kind !== 'notStored';
}
