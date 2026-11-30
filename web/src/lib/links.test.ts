import { describe, expect, it } from 'vitest';
import { opensElsewhere } from './links';

const plain = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0 };

describe('opensElsewhere', () => {
  it('is false for a plain left click', () => {
    expect(opensElsewhere(plain)).toBe(false);
  });

  it('is true when a modifier or the middle button opens it in a new tab or window', () => {
    expect(opensElsewhere({ ...plain, metaKey: true })).toBe(true);
    expect(opensElsewhere({ ...plain, ctrlKey: true })).toBe(true);
    expect(opensElsewhere({ ...plain, shiftKey: true })).toBe(true);
    expect(opensElsewhere({ ...plain, altKey: true })).toBe(true);
    expect(opensElsewhere({ ...plain, button: 1 })).toBe(true);
  });
});
