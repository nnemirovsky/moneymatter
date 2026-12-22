import { SUBSCRIPTION_FREQUENCIES, SUBSCRIPTION_INTERVAL_UNITS, SUBSCRIPTION_WEEKEND_SHIFTS } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';

import { daysFromSchedule, isWithinDaysOfDueDate } from './due-date-window';

const at = (iso: string) => new Date(iso + 'T12:00:00Z');
const monthly = (dueDate: string) => ({
  dueDate,
  anchorDay: Number(dueDate.slice(8)),
  frequency: SUBSCRIPTION_FREQUENCIES.monthly,
});

describe('daysFromSchedule', () => {
  it('measures to the nearest monthly due date, before or after', () => {
    const args = { dueDate: '2025-01-30', frequency: SUBSCRIPTION_FREQUENCIES.monthly, anchorDay: 30 };
    expect(daysFromSchedule({ transactionTime: at('2025-05-30'), ...args })).toBe(0);
    expect(daysFromSchedule({ transactionTime: at('2025-05-27'), ...args })).toBe(3);
    expect(daysFromSchedule({ transactionTime: at('2025-06-02'), ...args })).toBe(3);
    expect(daysFromSchedule({ transactionTime: at('2025-05-15'), ...args })).toBe(15);
  });

  it('clamps a 30th anchor to the end of February, leap year included', () => {
    const args = { dueDate: '2025-01-30', frequency: SUBSCRIPTION_FREQUENCIES.monthly, anchorDay: 30 };
    expect(daysFromSchedule({ transactionTime: at('2025-02-28'), ...args })).toBe(0);
    expect(daysFromSchedule({ transactionTime: at('2025-03-01'), ...args })).toBe(1);
    expect(daysFromSchedule({ transactionTime: at('2028-02-29'), ...args })).toBe(0);
    expect(daysFromSchedule({ transactionTime: at('2025-03-30'), ...args })).toBe(0);
  });

  it('crosses year boundaries in both directions', () => {
    const args = { dueDate: '2025-06-30', frequency: SUBSCRIPTION_FREQUENCIES.monthly, anchorDay: 30 };
    expect(daysFromSchedule({ transactionTime: at('2026-01-02'), ...args })).toBe(3);
    expect(daysFromSchedule({ transactionTime: at('2024-12-31'), ...args })).toBe(1);
  });

  it('follows a quarterly and a weekly schedule', () => {
    expect(
      daysFromSchedule({
        transactionTime: at('2025-04-03'),
        dueDate: '2025-01-01',
        frequency: SUBSCRIPTION_FREQUENCIES.quarterly,
        anchorDay: 1,
      }),
    ).toBe(2);
    expect(
      daysFromSchedule({
        transactionTime: at('2025-02-15'),
        dueDate: '2025-01-01',
        frequency: SUBSCRIPTION_FREQUENCIES.quarterly,
        anchorDay: 1,
      }),
    ).toBeGreaterThan(30);
    expect(
      daysFromSchedule({
        transactionTime: at('2025-01-12'),
        dueDate: '2025-01-01',
        frequency: SUBSCRIPTION_FREQUENCIES.weekly,
        anchorDay: 1,
      }),
    ).toBe(3);
  });
});

describe('daysFromSchedule with a custom interval', () => {
  it('steps a day interval from the due date', () => {
    const args = {
      dueDate: '2025-01-01',
      frequency: SUBSCRIPTION_FREQUENCIES.custom,
      intervalUnit: SUBSCRIPTION_INTERVAL_UNITS.day,
      intervalCount: 30,
      anchorDay: 1,
    };
    expect(daysFromSchedule({ transactionTime: at('2025-03-02'), ...args })).toBe(0);
    expect(daysFromSchedule({ transactionTime: at('2025-03-01'), ...args })).toBe(1);
    expect(daysFromSchedule({ transactionTime: at('2025-03-17'), ...args })).toBe(15);
  });

  it('steps a month interval like the matching preset', () => {
    const custom = {
      dueDate: '2025-01-30',
      frequency: SUBSCRIPTION_FREQUENCIES.custom,
      intervalUnit: SUBSCRIPTION_INTERVAL_UNITS.month,
      intervalCount: 2,
      anchorDay: 30,
    };
    expect(daysFromSchedule({ transactionTime: at('2025-03-30'), ...custom })).toBe(0);
    expect(daysFromSchedule({ transactionTime: at('2025-02-28'), ...custom })).toBeGreaterThan(20);
  });

  it('throws for a custom frequency without a step', () => {
    expect(() =>
      daysFromSchedule({
        transactionTime: at('2025-03-02'),
        dueDate: '2025-01-01',
        frequency: SUBSCRIPTION_FREQUENCIES.custom,
        anchorDay: 1,
      }),
    ).toThrow();
  });
});

describe('daysFromSchedule with payment days and weekend moves', () => {
  it('measures to the nearer of the two semi-monthly days', () => {
    const args = {
      dueDate: '2025-01-15',
      frequency: SUBSCRIPTION_FREQUENCIES.semiMonthly,
      anchorDay: 15,
      secondAnchorDay: 31,
    };
    expect(daysFromSchedule({ transactionTime: at('2025-02-28'), ...args })).toBe(0);
    expect(daysFromSchedule({ transactionTime: at('2025-03-02'), ...args })).toBe(2);
    expect(daysFromSchedule({ transactionTime: at('2025-03-13'), ...args })).toBe(2);
  });

  it('measures to the day a weekend due date moves to', () => {
    // 2025-03-15 is a Saturday.
    const args = { dueDate: '2025-01-15', frequency: SUBSCRIPTION_FREQUENCIES.monthly, anchorDay: 15 };
    const transactionTime = at('2025-03-17');
    expect(daysFromSchedule({ transactionTime, ...args })).toBe(2);
    expect(daysFromSchedule({ transactionTime, ...args, weekendShift: SUBSCRIPTION_WEEKEND_SHIFTS.after })).toBe(0);
    expect(daysFromSchedule({ transactionTime, ...args, weekendShift: SUBSCRIPTION_WEEKEND_SHIFTS.before })).toBe(3);
  });
});

describe('isWithinDaysOfDueDate', () => {
  it('is inclusive of the window edge and rejects outside it', () => {
    const subscription = monthly('2025-01-30');
    expect(isWithinDaysOfDueDate({ transactionTime: at('2025-05-27'), days: 3, subscription })).toBe(true);
    expect(isWithinDaysOfDueDate({ transactionTime: at('2025-05-26'), days: 3, subscription })).toBe(false);
  });

  it('never matches a subscription without a due date', () => {
    expect(
      isWithinDaysOfDueDate({
        transactionTime: at('2025-05-30'),
        days: 3,
        subscription: { dueDate: null, anchorDay: null, frequency: SUBSCRIPTION_FREQUENCIES.monthly },
      }),
    ).toBe(false);
  });
});
