import { describe, expect, it } from 'vitest';

import { ownRelation } from '@/features/sidewalk-slots/slot-ownership';

describe('ownRelation', () => {
  it('takes what the server says', () => {
    expect(ownRelation({ slotId: 1, viewerRelation: 'RENTING' }, new Set())).toBe('RENTING');
    expect(ownRelation({ slotId: 1, viewerRelation: 'APPLIED' }, new Set([1]))).toBe('APPLIED');
  });

  it('counts a hold just taken in this tab before the list reloads', () => {
    expect(ownRelation({ slotId: 2, viewerRelation: null }, new Set([2]))).toBe('HOLDING');
    expect(ownRelation({ slotId: 2 }, new Set([2]))).toBe('HOLDING');
  });

  it("is nothing for a slot that is not the vendor's", () => {
    expect(ownRelation({ slotId: 3, viewerRelation: null }, new Set([2]))).toBeNull();
    expect(ownRelation({ slotId: 3 }, new Set())).toBeNull();
  });
});
