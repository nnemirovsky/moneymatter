import { toUtcDateString, toZonedDateString } from '@common/utils/date';
import { subDays } from 'date-fns';

/** `yyyy-MM-dd` of today in `zone`, or of the day `daysAgo` days before it. */
export const localDay = ({
  zone,
  daysAgo = 0,
  now = new Date(),
}: {
  zone: string;
  daysAgo?: number;
  now?: Date;
}): string => {
  // Noon UTC of the zone's calendar day: whole days back from it never cross a day through a clock change.
  const noonOfDay = new Date(`${toZonedDateString({ date: now, timezone: zone })}T12:00:00Z`);

  return toUtcDateString(subDays(noonOfDay, daysAgo));
};
