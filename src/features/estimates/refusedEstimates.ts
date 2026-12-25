// "Enter it again" for an estimate the server refused (review 2026-12-25, #3). The refused estimate
// stays on screen until its group is saved again or the person taps "Throw away". Pure.

import type { Draft } from './EstimateRow';
import type { RejectedEstimate } from './estimateOutbox';

/** The row's draft, prefilled from the refused estimate. */
export function draftFromRefused(r: Pick<RejectedEstimate, 'qty' | 'unit'>): Draft {
  return { unit: r.unit, text: String(r.qty) };
}

/**
 * Refused estimates to clear after a save: those being entered again whose group was in the saved
 * batch. Nothing is cleared when the batch couldn't be stored on the device.
 */
export function refusedClearedBySave(
  reentering: Readonly<Record<string, readonly string[]>>,
  savedGroupIds: readonly string[],
  stored: boolean,
): string[] {
  if (!stored) return [];
  return savedGroupIds.flatMap((g) => reentering[g] ?? []);
}
