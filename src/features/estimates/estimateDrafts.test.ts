import { describe, expect, it } from 'vitest';
import { memoryStore, scopedStore } from '../../lib/scopedStore';
import { DRAFT_MAX_AGE_MS, readDrafts, writeDrafts } from './estimateDrafts';

describe('estimate drafts on the phone', () => {
  it('keep what was typed across leaving the screen', () => {
    const store = memoryStore();
    writeDrafts(store, 'p1', { g1: { unit: 'bin', text: '2,5' } }, 1000);
    expect(readDrafts(store, 'p1', 2000)).toEqual({ g1: { unit: 'bin', text: '2,5' } });
  });
  it('are cleared by an empty save and kept per plant', () => {
    const store = memoryStore();
    writeDrafts(store, 'p1', { g1: { unit: 'load', text: '3' } }, 1000);
    expect(readDrafts(store, 'p2', 2000)).toEqual({});
    writeDrafts(store, 'p1', {}, 3000);
    expect(readDrafts(store, 'p1', 4000)).toEqual({});
  });
  it('drop old or broken data', () => {
    const store = memoryStore();
    writeDrafts(store, 'p1', { g1: { unit: 'load', text: '3' } }, 0);
    expect(readDrafts(store, 'p1', DRAFT_MAX_AGE_MS + 1)).toEqual({});
    store.setItem('estimates.drafts.v1', '{oops');
    expect(readDrafts(store, 'p1')).toEqual({});
    store.setItem(
      'estimates.drafts.v1',
      JSON.stringify({
        plantId: 'p1',
        savedAt: Date.now(),
        drafts: { g: { unit: 'kg', text: '1' } },
      }),
    );
    expect(readDrafts(store, 'p1')).toEqual({});
  });
  it("are the signed-in account's own (another account on the same phone sees none)", () => {
    const base = memoryStore();
    writeDrafts(scopedStore(base, 'userA'), 'p1', { g1: { unit: 'load', text: '3' } }, 1000);
    expect(readDrafts(scopedStore(base, 'userB'), 'p1', 2000)).toEqual({});
    expect(readDrafts(scopedStore(base, 'userA'), 'p1', 2000)).toEqual({
      g1: { unit: 'load', text: '3' },
    });
  });
});
