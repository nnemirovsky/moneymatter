import { i18nextReady, t } from '@i18n/index';
import { beforeAll, describe, expect, it } from '@jest/globals';

import type { BackupFileName } from '../registry';
import { convertForkArchive } from './convert-fork-archive';

type Row = Record<string, unknown>;

const convert = ({ files, customCurrencies = [] }: { files: Record<string, Row[]>; customCurrencies?: Row[] }) => {
  const data = new Map(Object.entries(files) as [BackupFileName, Row[]][]);
  convertForkArchive({ data, customCurrencies });
  return data;
};

beforeAll(async () => {
  await i18nextReady;
});

describe('convertForkArchive', () => {
  it('moves a custom currency definition into the holding and caps its decimals', () => {
    const data = convert({
      files: {
        'users-currencies': [
          {
            currencyCode: 'TOKEN',
            decimalsOverride: null,
            rateSource: 'coingecko',
            rateSourceConfig: { coinId: 'token', quoteCurrency: 'USD' },
            rateSourceHttpFingerprint: null,
          },
          { currencyCode: 'USD', rateSource: 'provider', rateSourceConfig: null, rateSourceHttpFingerprint: null },
        ],
      },
      customCurrencies: [{ code: 'TOKEN', currency: 'Token', digits: 18, symbol: 'T', isCustom: true }],
    });

    expect(data.get('users-currencies')).toEqual([
      {
        currencyCode: 'TOKEN',
        nameOverride: 'Token',
        symbolOverride: 'T',
        decimalsOverride: 8,
        rateSource: 'coingecko',
        rateSourceConfig: { coinId: 'token', quoteCurrency: 'USD' },
      },
      {
        currencyCode: 'USD',
        nameOverride: null,
        symbolOverride: null,
        decimalsOverride: null,
        rateSource: 'manual',
        rateSourceConfig: null,
      },
    ]);
  });

  it('converts the bank link balances, the one amount kept in cents, and no account column', () => {
    const data = convert({
      files: {
        accounts: [
          {
            currencyCode: 'USD',
            currentBalance: '15.500000000000000000',
            externalData: { bankConnection: { balanceReconciliation: { systemBalance: 1550, difference: -50 } } },
          },
        ],
      },
    });

    expect(data.get('accounts')).toEqual([
      {
        currencyCode: 'USD',
        currentBalance: '15.500000000000000000',
        externalData: { bankConnection: { balanceReconciliation: { systemBalance: 15.5, difference: -0.5 } } },
      },
    ]);
  });

  it('refuses a transaction without a base-currency amount, naming its currency', () => {
    expect(() =>
      convert({ files: { transactions: [{ currencyCode: 'TOKEN', amount: '1', refAmount: null }] } }),
    ).toThrow(t({ key: 'backup.restore.errors.customCurrencyWithoutRate', variables: { code: 'TOKEN' } }));
  });

  it('renames the stored time zone and keeps the push opt-outs', () => {
    const data = convert({
      files: {
        'user-settings': [
          {
            settings: {
              timeZone: 'Asia/Tbilisi',
              notifications: { push: { groups: { assistant: false, sharing: true } } },
            },
          },
        ],
      },
    });

    expect(data.get('user-settings')).toEqual([
      { settings: { timezone: 'Asia/Tbilisi', notifications: { assistant: { push: false, browser: false } } } },
    ]);
  });
});
