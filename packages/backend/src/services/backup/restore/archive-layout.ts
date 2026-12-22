const CUSTOM_CURRENCIES_PATH = 'reference/custom-currencies.json';

interface ArchiveLayout {
  /** The upstream format version whose names and tracker shape the archive follows. */
  schemaVersion: number;
  /**
   * Written by a build of this fork that numbered its formats on its own: money is already decimal,
   * and custom currencies are defined in a reference file.
   */
  isForkLayout: boolean;
}

/**
 * Upstream and this fork both wrote archives with format versions 2 and 3. Upstream's hold integer
 * cents, the fork's hold decimals, so the version alone cannot say how to read the money:
 *
 * - The fork wrote `reference/custom-currencies.json` into every archive, empty or not, from the day
 *   it had custom currencies. No upstream version has that file.
 * - The fork's earlier version 2 has no such file but still uses the "budget" file names, which
 *   upstream dropped with its own version 2.
 *
 * Version 1 is the same on both sides, and from version 4 on there is one numbering.
 */
export function detectArchiveLayout({
  formatVersion,
  parsedByPath,
}: {
  formatVersion: number;
  parsedByPath: ReadonlyMap<string, unknown>;
}): ArchiveLayout {
  if (formatVersion !== 2 && formatVersion !== 3) return { schemaVersion: formatVersion, isForkLayout: false };

  const hasBudgetNames = parsedByPath.has('data/budgets.json') && !parsedByPath.has('data/trackers.json');
  const isForkLayout = parsedByPath.has(CUSTOM_CURRENCIES_PATH) || (formatVersion === 2 && hasBudgetNames);
  if (!isForkLayout) return { schemaVersion: formatVersion, isForkLayout };

  // The fork's trackers have a `type` and no rules, whatever its version number says.
  return { schemaVersion: hasBudgetNames ? 1 : 2, isForkLayout };
}
