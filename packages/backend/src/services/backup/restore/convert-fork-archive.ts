import { CUSTOM_CURRENCY_DECIMALS_MAX } from '@bt/shared/types';
import { t } from '@i18n/index';
import { ValidationError } from '@js/errors';
import { MONEY_JSON_FIELDS_20261115 } from '@root/migrations/utils/money-columns-20261115';
import isPlainObject from 'lodash/isPlainObject';

import type { BackupFileName } from '../registry';
import { type V1ConversionRules, buildV1ConversionRules, convertV1MoneyToDecimal } from './convert-v1-money';

type Row = Record<string, unknown>;

const asObject = (value: unknown): Row | null => (isPlainObject(value) ? (value as Row) : null);

/** The balances compared when an account was linked to a bank: the one amount the fork kept in cents. */
let centsRules: V1ConversionRules | undefined;
const getCentsRules = (): V1ConversionRules => {
  centsRules ??= buildV1ConversionRules({
    columns: [],
    jsonFields: MONEY_JSON_FIELDS_20261115.filter(({ table }) => table === 'Accounts'),
  });
  return centsRules;
};

/**
 * Move each custom currency's definition from the reference file into the user's `users-currencies`
 * row, where the restore reads it. A custom row the file does not define keeps no override, so the
 * restore treats its code as unknown. Decimals are capped at the most a currency may have; the
 * restore rounds the amounts to them.
 */
function applyCurrencyDefinitions({
  data,
  customCurrencies,
}: {
  data: Map<BackupFileName, Row[]>;
  customCurrencies: Row[];
}): void {
  const definitionByCode = new Map(customCurrencies.map((row) => [String(row.code), row]));

  for (const row of data.get('users-currencies') ?? []) {
    const definition = definitionByCode.get(String(row.currencyCode));
    const digits = definition?.digits;

    row.nameOverride = definition?.currency ?? null;
    row.symbolOverride = definition?.symbol ?? null;
    row.decimalsOverride = typeof digits === 'number' ? Math.min(digits, CUSTOM_CURRENCY_DECIMALS_MAX) : null;
    // `provider` was the fork's name for the market rates of an ISO currency.
    if (!definition || row.rateSource === 'provider') {
      row.rateSource = 'manual';
      row.rateSourceConfig = null;
    }
    delete row.rateSourceHttpFingerprint;
  }
}

const REF_AMOUNT_ATTRIBUTES = {
  accounts: ['refInitialBalance', 'refCurrentBalance', 'refCreditLimit'],
  transactions: ['refAmount', 'refCommissionRate'],
} as const satisfies Partial<Record<BackupFileName, readonly string[]>>;

/**
 * The fork left base-currency amounts `null` while a custom currency had no rate. The columns are
 * required, and a made-up amount would corrupt every total, so such an archive is refused by name.
 */
function assertRefAmountsPresent({ data }: { data: Map<BackupFileName, Row[]> }): void {
  for (const [fileName, attrNames] of Object.entries(REF_AMOUNT_ATTRIBUTES)) {
    for (const row of data.get(fileName as BackupFileName) ?? []) {
      if (attrNames.every((attrName) => row[attrName] !== null)) continue;
      throw new ValidationError({
        message: t({
          key: 'backup.restore.errors.customCurrencyWithoutRate',
          variables: { code: String(row.currencyCode) },
        }),
      });
    }
  }
}

/** Notification categories that took over the fork's push groups. */
const CATEGORY_BY_PUSH_GROUP: Record<string, string> = {
  reminders: 'subscriptionReminders',
  sharing: 'invitations',
  assistant: 'assistant',
};

/** Rename the stored time zone, and carry each push group the user turned off to its category. */
function convertSettings({ settings }: { settings: Row }): void {
  if ('timeZone' in settings) {
    settings.timezone ??= settings.timeZone;
    delete settings.timeZone;
  }

  const notifications = asObject(settings.notifications);
  const groups = asObject(asObject(notifications?.push)?.groups);
  if (!notifications || !groups) return;

  for (const [group, category] of Object.entries(CATEGORY_BY_PUSH_GROUP)) {
    if (groups[group] !== false) continue;
    notifications[category] = { ...asObject(notifications[category]), push: false, browser: false };
  }
  delete notifications.push;
}

/**
 * Rewrite an archive of the fork's own layout (see `detectArchiveLayout`) to the shape every later
 * restore step expects, in place. Runs after the tracker names are normalized.
 */
export function convertForkArchive({
  data,
  customCurrencies,
}: {
  data: Map<BackupFileName, Row[]>;
  customCurrencies: Row[];
}): void {
  convertV1MoneyToDecimal({ data, rules: getCentsRules() });
  applyCurrencyDefinitions({ data, customCurrencies });
  assertRefAmountsPresent({ data });
  for (const row of data.get('transactions') ?? []) delete row.refAmountMissing;

  for (const row of data.get('user-settings') ?? []) {
    const settings = asObject(row.settings);
    if (settings) convertSettings({ settings });
  }
}
