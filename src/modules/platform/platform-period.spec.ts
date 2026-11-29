import { monthStarts } from './platform-period.js';

describe('monthStarts', () => {
  it('counts months in Dhaka time', () => {
    // 1 Dec 2026, 01:00 in Dhaka is still 30 Nov in UTC.
    const months = monthStarts(new Date('2026-11-30T19:00:00Z'));
    expect(months.thisMonth.toISOString()).toBe('2026-11-30T18:00:00.000Z');
    expect(months.lastMonth.toISOString()).toBe('2026-10-31T18:00:00.000Z');
    expect(months.months.at(-1)).toBe('2026-12');
  });

  it('lists the last 12 months, oldest first, across a new year', () => {
    const months = monthStarts(new Date('2026-02-10T06:00:00Z'));
    expect(months.months).toHaveLength(12);
    expect(months.months[0]).toBe('2025-03');
    expect(months.months[11]).toBe('2026-02');
    expect(months.yearFrom.toISOString()).toBe('2025-02-28T18:00:00.000Z');
  });
});
