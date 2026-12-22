import { resolveRecurrenceStep, shiftOffWeekend, type ScheduleRule } from '@bt/shared/subscriptions/recurrence';
import { SUBSCRIPTION_FREQUENCIES, SUBSCRIPTION_INTERVAL_UNITS } from '@bt/shared/types';

import { utcDayNumber } from './period-match-window';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_PER_WEEK = 7;
const MONTHS_PER_YEAR = 12;

const daysInMonth = ({ year, month }: { year: number; month: number }): number =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** The due date in the month at `monthIndex` (months since year 0), clamped to the month end the way the schedule is. */
const dueDayNumberInMonth = ({ monthIndex, anchorDay }: { monthIndex: number; anchorDay: number }): number => {
  const year = Math.floor(monthIndex / MONTHS_PER_YEAR);
  const month = monthIndex - year * MONTHS_PER_YEAR;
  return Date.UTC(year, month, Math.min(anchorDay, daysInMonth({ year, month }))) / DAY_MS;
};

const monthIndexOf = ({ date }: { date: Date }): number => date.getUTCFullYear() * MONTHS_PER_YEAR + date.getUTCMonth();

/** Schedule dates (as day numbers, before any weekend move) on both sides of the transaction, nearest ones included. */
const nominalDaysAround = ({
  transactionTime,
  dueDate,
  rule,
}: {
  transactionTime: Date;
  dueDate: string;
  rule: ScheduleRule & { anchorDay: number };
}): number[] => {
  const txMonth = monthIndexOf({ date: transactionTime });

  if (rule.frequency === SUBSCRIPTION_FREQUENCIES.semiMonthly) {
    const anchorDays = [rule.anchorDay, rule.secondAnchorDay ?? rule.anchorDay];
    return [-1, 0, 1].flatMap((offset) =>
      anchorDays.map((anchorDay) => dueDayNumberInMonth({ monthIndex: txMonth + offset, anchorDay })),
    );
  }

  const reference = new Date(dueDate + 'T00:00:00Z');
  const step = resolveRecurrenceStep(rule);

  if (step.unit === SUBSCRIPTION_INTERVAL_UNITS.day || step.unit === SUBSCRIPTION_INTERVAL_UNITS.week) {
    const dayStep = step.unit === SUBSCRIPTION_INTERVAL_UNITS.week ? step.count * DAYS_PER_WEEK : step.count;
    const referenceDay = utcDayNumber({ date: reference });
    const index = Math.floor((utcDayNumber({ date: transactionTime }) - referenceDay) / dayStep);
    return [-1, 0, 1, 2].map((offset) => referenceDay + (index + offset) * dayStep);
  }

  const monthStep = step.unit === SUBSCRIPTION_INTERVAL_UNITS.year ? step.count * MONTHS_PER_YEAR : step.count;
  const referenceMonth = monthIndexOf({ date: reference });
  const index = Math.floor((txMonth - referenceMonth) / monthStep);
  return [-1, 0, 1, 2].map((offset) =>
    dueDayNumberInMonth({ monthIndex: referenceMonth + (index + offset) * monthStep, anchorDay: rule.anchorDay }),
  );
};

/**
 * How many days the transaction's day lies from the nearest due date of the schedule that starts at
 * `dueDate` (month-end clamped to `anchorDay`, weekend move included). Both sides count UTC days,
 * the way `period-match-window` does. The rule is checked against the schedule, not against stored
 * periods, so the historical suggester can evaluate it without reading periods.
 */
export const daysFromSchedule = ({
  transactionTime,
  dueDate,
  ...rule
}: ScheduleRule & {
  transactionTime: Date;
  dueDate: string;
  anchorDay: number;
}): number => {
  const txDay = utcDayNumber({ date: transactionTime });

  return Math.min(
    ...nominalDaysAround({ transactionTime, dueDate, rule }).map((nominalDay) => {
      const date = new Date(nominalDay * DAY_MS).toISOString().slice(0, 10);
      const dueDay = utcDayNumber({ date: new Date(shiftOffWeekend({ date, shift: rule.weekendShift })) });
      return Math.abs(dueDay - txDay);
    }),
  );
};

/** Whether the transaction lands within `days` days (inclusive) of a due date of the subscription's schedule. */
export const isWithinDaysOfDueDate = ({
  transactionTime,
  days,
  subscription,
}: {
  transactionTime: Date;
  days: number;
  subscription: ScheduleRule & { dueDate: string | null };
}): boolean => {
  if (!subscription.dueDate) return false;

  return (
    daysFromSchedule({
      transactionTime,
      dueDate: subscription.dueDate,
      frequency: subscription.frequency,
      intervalUnit: subscription.intervalUnit,
      intervalCount: subscription.intervalCount,
      anchorDay: subscription.anchorDay ?? new Date(subscription.dueDate + 'T00:00:00Z').getUTCDate(),
      secondAnchorDay: subscription.secondAnchorDay,
      weekendShift: subscription.weekendShift,
    }) <= days
  );
};
