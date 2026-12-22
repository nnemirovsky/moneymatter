import { timeInputSchema } from '@common/lib/time-zones/resolve-time-input';
import { resolveUserTimeInput } from '@common/lib/time-zones/resolve-user-time';
import { ianaTimeZone, recordId } from '@common/lib/zod/custom-types';
import { Money } from '@common/types/money';
import { adjustAccountBalance } from '@services/accounts/balance-adjustment';
import { z } from 'zod';

import { defineTool } from '../define-tool';

export const adjustAccountBalanceTool = defineTool({
  name: 'adjust_account_balance',
  toolset: 'core',
  access: 'write',
  description:
    'Set an account to a specific balance by creating an adjustment transaction for the difference. Returns the previous balance, new balance, and the generated transaction (null if the balance was already at the target). On an "asset" account it sets the value as of the UTC date of time instead: one valuation per date (setting a date again replaces it), and later valuations keep their values.',
  input: {
    accountId: recordId().describe('ID of the account to adjust.'),
    newBalance: z
      .number()
      .describe('Target balance as a decimal (e.g. 1500.00). An adjustment transaction is created for the diff.'),
    note: z.string().max(1000).optional().describe('Optional note to attach to the adjustment transaction.'),
    time: timeInputSchema()
      .optional()
      .describe(
        "When the adjustment is recorded against. Default: now. Prefer the user's local wall time without an offset (e.g. 2026-10-21T16:00), plus timeZone when elsewhere. Never convert to UTC",
      ),
    timeZone: ianaTimeZone()
      .optional()
      .describe("IANA zone the wall time is read in and the adjustment records. Default: the user's own zone"),
  },
  run: async ({ userId, args }) => {
    const when = await resolveUserTimeInput({ userId, mode: 'create', value: args.time, timeZone: args.timeZone });

    const result = await adjustAccountBalance({
      userId,
      accountId: args.accountId,
      targetBalance: Money.fromDecimal(args.newBalance),
      note: args.note,
      time: when.time,
      timeZone: when.timeZone,
      utcOffsetMinutes: when.utcOffsetMinutes,
    });

    return {
      previousBalance: result.previousBalance,
      newBalance: result.newBalance,
      transaction: result.transaction,
    };
  },
});
