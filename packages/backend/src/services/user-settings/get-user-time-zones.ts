import { getStoredTimezone } from './get-user-timezone';

/**
 * Both zones from one read: the viewing zone to read wall clocks and cut days in (`UTC` fallback), and the
 * stored one to record on a row (`null` when nobody chose, so a zone nobody chose is never stamped).
 */
export const getUserTimeZones = async ({
  userId,
}: {
  userId: number;
}): Promise<{ viewingZone: string; storedZone: string | null }> => {
  const storedZone = await getStoredTimezone({ userId });
  return { viewingZone: storedZone ?? 'UTC', storedZone };
};
