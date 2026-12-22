import { isoCurrencyCode } from '@common/lib/zod/custom-types';
import { startBaseCurrencyChange } from '@services/currencies/start-base-currency-change.service';
import { getUserBaseCurrency, setBaseUserCurrency } from '@services/user.service';

import { defineTool } from '../define-tool';
import { assertBaseCurrencyUnlocked, requireScope } from './helpers';

export const changeBaseCurrencyTool = defineTool({
  name: 'change_base_currency',
  toolset: 'currencies',
  access: 'write',
  // The two branches follow two REST routes with different guards, so `run` applies them: a first
  // base is POST /user/currencies/base (open to a read-only user, base-currency lock), a change is
  // POST /user/currencies/change-base (no read-only user, no lock check: the enqueue takes the lock
  // itself and answers a second change with the proper refusal).
  allowReadOnly: true,
  lock: false,
  description:
    'Set the base (reporting) currency. For a user with none yet it sets it at once and returns the currency row. For a user who has one it starts a background change and returns { jobId, state }: the change recalculates the whole history in the new currency and blocks every other edit until it finishes, so call it only when the user asked for it. Poll get_base_currency_change_status for the outcome. Only ISO currencies with historical rates are accepted (see list_supported_currencies).',
  input: {
    newCurrencyCode: isoCurrencyCode().describe('ISO 4217 code of the new base currency, such as "USD".'),
  },
  run: async ({ userId, args, extra }) => {
    const baseCurrency = await getUserBaseCurrency({ userId });

    if (!baseCurrency) {
      await assertBaseCurrencyUnlocked({ userId });
      return setBaseUserCurrency({ userId, currencyCode: args.newCurrencyCode });
    }

    requireScope({ extra, scope: 'finance:write' });
    const { jobId, state } = await startBaseCurrencyChange({ userId, newCurrencyCode: args.newCurrencyCode });
    return { jobId, state };
  },
});
