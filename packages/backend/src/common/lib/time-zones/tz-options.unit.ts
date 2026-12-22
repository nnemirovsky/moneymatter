import { describe, expect, it } from '@jest/globals';

import { localDay } from './tz-options';

describe('localDay', () => {
  it('names the calendar day of the zone, not of UTC', () => {
    const now = new Date('2026-10-31T21:30:00Z');
    expect(localDay({ zone: 'Asia/Tbilisi', now })).toBe('2026-11-01');
    expect(localDay({ zone: 'UTC', now })).toBe('2026-10-31');
    expect(localDay({ zone: 'America/New_York', now })).toBe('2026-10-31');
  });

  it('counts days back in the zone', () => {
    expect(localDay({ zone: 'Asia/Tbilisi', daysAgo: 30, now: new Date('2026-10-31T21:30:00Z') })).toBe('2026-10-02');
  });
});
