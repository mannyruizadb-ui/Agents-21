// Unsaved estimate drafts kept in the signed-in account's own storage (review 2026-12-25, #9), so
// leaving the screen, a reload or a phone call never loses what was typed. Per plant; cleared when
// the batch is saved. Pure apart from the store passed in.

import type { KeyValueStore } from '../../lib/scopedStore';
import type { EstimateUnit } from './estimateMath';

export interface StoredDraft {
  unit: EstimateUnit;
  text: string;
}

export const DRAFTS_KEY = 'estimates.drafts.v1';
const UNITS: readonly string[] = ['load', 'basket', 'bin'];
/** Older drafts are dropped: an estimate from yesterday is not today's dirty work. */
export const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function readDrafts(
  store: KeyValueStore,
  plantId: string,
  nowMs: number = Date.now(),
): Record<string, StoredDraft> {
  try {
    const v: unknown = JSON.parse(store.getItem(DRAFTS_KEY) ?? 'null');
    if (typeof v !== 'object' || v === null) return {};
    const o = v as { plantId?: unknown; savedAt?: unknown; drafts?: unknown };
    if (o.plantId !== plantId || typeof o.savedAt !== 'number') return {};
    if (nowMs - o.savedAt > DRAFT_MAX_AGE_MS) return {};
    if (typeof o.drafts !== 'object' || o.drafts === null) return {};
    const out: Record<string, StoredDraft> = {};
    for (const [id, d] of Object.entries(o.drafts as Record<string, unknown>)) {
      if (typeof d !== 'object' || d === null) continue;
      const { unit, text } = d as { unit?: unknown; text?: unknown };
      if (typeof unit === 'string' && UNITS.includes(unit) && typeof text === 'string') {
        out[id] = { unit: unit as EstimateUnit, text: text.slice(0, 20) };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function writeDrafts(
  store: KeyValueStore,
  plantId: string,
  drafts: Record<string, StoredDraft>,
  nowMs: number = Date.now(),
): void {
  try {
    store.setItem(
      DRAFTS_KEY,
      Object.keys(drafts).length === 0
        ? 'null'
        : JSON.stringify({ plantId, savedAt: nowMs, drafts }),
    );
  } catch {
    // not kept; still on screen
  }
}
